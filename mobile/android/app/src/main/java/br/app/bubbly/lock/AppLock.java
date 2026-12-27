package br.app.bubbly.lock;

import android.app.KeyguardManager;
import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.os.Build;
import android.os.SystemClock;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.inputmethod.InputMethodManager;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import androidx.activity.OnBackPressedCallback;
import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager.Authenticators;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import br.app.bubbly.R;
import com.getcapacitor.BridgeActivity;
import java.util.function.Consumer;

/**
 * A capa que esconde a agenda e a confirmação do celular. Tudo roda na thread principal. Ninguém fica trancado para
 * fora: sem senha no celular, o bloqueio se desliga e a capa sai.
 */
public final class AppLock {
  /** Sobrevive à recriação da tela no mesmo processo. Processo novo ou app fechado de vez começa do zero. */
  private static final class Session {
    final LockPolicy.Away away = new LockPolicy.Away();
    boolean locked;
    boolean asked;
  }

  private static final class Bars {
    final Drawable background;
    final boolean lightStatus;
    final boolean lightNavigation;
    final int statusColor;
    final int navigationColor;

    Bars(Drawable background, boolean lightStatus, boolean lightNavigation, int statusColor, int navigationColor) {
      this.background = background;
      this.lightStatus = lightStatus;
      this.lightNavigation = lightNavigation;
      this.statusColor = statusColor;
      this.navigationColor = navigationColor;
    }
  }

  private static final String PURPLE = "#6D4AFF";

  private static Session session = new Session();

  private final BridgeActivity activity;
  private final OnBackPressedCallback back = new OnBackPressedCallback(true) {
    @Override
    public void handleOnBackPressed() {
      activity.moveTaskToBack(true);
    }
  };
  private LockStore store;
  private BiometricPrompt prompt;
  private View cover;
  private Bars barsBefore;
  private Consumer<Boolean> pending;
  private boolean started;

  public AppLock(BridgeActivity activity) {
    this.activity = activity;
  }

  public void onCreate() {
    store = LockStore.of(activity);
    // Criado aqui para o androidx religar a resposta depois de uma recriação da tela.
    prompt = new BiometricPrompt(activity, ContextCompat.getMainExecutor(activity), new BiometricPrompt.AuthenticationCallback() {
      @Override
      public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
        answer(true);
        // Depois de uma recriação da tela não há pedido anotado nesta instância, mas a confirmação vale.
        release();
      }

      @Override
      public void onAuthenticationError(int code, @NonNull CharSequence message) {
        if (code == BiometricPrompt.ERROR_NO_DEVICE_CREDENTIAL || !secure()) {
          disable();
          answer(true);
        } else {
          answer(false);
        }
      }
    });
    dropIfInsecure();
    if (session.locked || absenceRequiresLock()) cover();
    applyRecents();
  }

  public void onStart() {
    started = true;
    dropIfInsecure();
    // Com um pedido aberto também: a agenda não pode aparecer enquanto a resposta não chega.
    if (absenceRequiresLock()) cover();
    askOnce();
  }

  public void onConfigurationChanged() {
    if (barsBefore != null) barsBefore = afterAppRepaint(barsBefore);
    paintBars(); // sem capa, não faz nada
  }

  public void onStop() {
    started = false;
    session.away.stopped(SystemClock.elapsedRealtime());
  }

  public void onDestroy() {
    if (pending != null) {
      // Recriação durante o desbloqueio: o pedido do sistema continua aberto e a resposta chega à tela nova. Cancelar
      // aqui deixaria esse pedido mudo. Nos outros casos a página que pediu vai embora, então cancela.
      if (cover == null || !activity.isChangingConfigurations()) {
        prompt.cancelAuthentication();
        session.asked = false;
      }
      answer(false); // o web não pode ficar esperando
    }
    if (activity.isFinishing()) session = new Session();
  }

  /** done recebe true se a pessoa confirmou (ou se o celular não tem mais senha). */
  public void authenticate(String reason, Consumer<Boolean> done) {
    if (!secure()) {
      disable();
      done.accept(true);
      return;
    }
    if (pending != null || activity.getSupportFragmentManager().isStateSaved()) {
      done.accept(false);
      return;
    }
    pending = done;
    BiometricPrompt.PromptInfo info = new BiometricPrompt.PromptInfo.Builder()
        .setTitle(activity.getString(R.string.lock_prompt_title))
        .setSubtitle(reason)
        .setAllowedAuthenticators(Authenticators.BIOMETRIC_WEAK | Authenticators.DEVICE_CREDENTIAL)
        .build();
    prompt.authenticate(info);
  }

  boolean asking() {
    return pending != null;
  }

  boolean secure() {
    KeyguardManager km = (KeyguardManager) activity.getSystemService(Context.KEYGUARD_SERVICE);
    return km != null && km.isDeviceSecure();
  }

  LockStore store() {
    return store;
  }

  /** Celular sem senha não tem como confirmar: desliga o que estava ligado. */
  void dropIfInsecure() {
    if (!secure() && (store.open() || store.actions() || cover != null)) disable();
  }

  /** Android 13+: com "ao abrir" ligado, a lista de apps recentes não mostra a agenda. */
  void applyRecents() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) activity.setRecentsScreenshotEnabled(!store.open());
  }

  private void disable() {
    store.clear();
    applyRecents();
    release();
  }

  private boolean absenceRequiresLock() {
    return session.away.returned(store.open(), secure(), SystemClock.elapsedRealtime());
  }

  /** Um pedido automático por bloqueio; depois dele, só pelo botão. */
  private void askOnce() {
    if (cover == null || session.asked || pending != null) return;
    // Depois do resume: antes disso o androidx pode ignorar o pedido.
    cover.post(() -> {
      if (started && cover != null && !session.asked && pending == null) unlock();
    });
  }

  private void answer(boolean confirmed) {
    if (confirmed) session.away.confirmed();
    Consumer<Boolean> done = pending;
    if (done == null) return;
    pending = null;
    done.accept(confirmed);
    // A capa entrou por cima de um pedido aberto que acabou sem confirmar: falta o pedido de desbloqueio.
    if (!confirmed && started) askOnce();
  }

  private void unlock() {
    session.asked = true;
    authenticate(activity.getString(R.string.lock_unlock_reason), ok -> {}); // quem libera é o sucesso ou disable()
  }

  private void cover() {
    if (cover != null) return;
    if (!session.locked) session.asked = false; // um pedido automático por bloqueio, mesmo se a tela for recriada
    session.locked = true;

    FrameLayout frame = new FrameLayout(activity);
    frame.setBackgroundColor(Color.parseColor(PURPLE));
    frame.setClickable(true);
    frame.setFocusableInTouchMode(true);

    ImageView splash = new ImageView(activity);
    splash.setImageResource(R.drawable.splash);
    splash.setScaleType(ImageView.ScaleType.CENTER_CROP);
    splash.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
    frame.addView(splash, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

    Button button = new Button(activity);
    button.setText(R.string.lock_unlock);
    button.setContentDescription(activity.getString(R.string.lock_unlock));
    button.setAllCaps(false);
    button.setTextSize(16);
    button.setTextColor(Color.parseColor(PURPLE));
    GradientDrawable pill = new GradientDrawable();
    pill.setColor(Color.WHITE);
    pill.setCornerRadius(dp(24));
    button.setBackground(new RippleDrawable(ColorStateList.valueOf(Color.parseColor("#336D4AFF")), pill, null));
    button.setMinHeight(dp(48));
    button.setMinWidth(dp(200));
    // Se um pedido ficou sem resposta, o toque não pode ficar mudo.
    button.setOnClickListener(v -> {
      answer(false);
      unlock();
    });
    FrameLayout.LayoutParams at = new FrameLayout.LayoutParams(
        ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL);
    at.bottomMargin = dp(96);
    frame.addView(button, at);

    activity.addContentView(frame, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    cover = frame;
    hidePage(true);
    frame.requestFocus();
    InputMethodManager keyboard = (InputMethodManager) activity.getSystemService(Context.INPUT_METHOD_SERVICE);
    if (keyboard != null) keyboard.hideSoftInputFromWindow(frame.getWindowToken(), 0);
    activity.getOnBackPressedDispatcher().addCallback(activity, back);

    // No onCreate o plugin SystemBars ainda vai pintar as barras: espera a tela entrar na janela.
    if (activity.getWindow().getDecorView().isAttachedToWindow()) paintBars();
    else cover.post(this::paintBars);
  }

  /**
   * A capa vai até as bordas. Onde o conteúdo não passa por baixo das barras, o que aparece atrás delas é o fundo da
   * janela (ou a cor da barra, antes do Android 15).
   */
  @SuppressWarnings("deprecation")
  private void paintBars() {
    if (cover == null) return;
    Window window = activity.getWindow();
    View decor = window.getDecorView();
    WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(window, decor);
    if (barsBefore == null) {
      barsBefore = new Bars(decor.getBackground(), bars.isAppearanceLightStatusBars(),
          bars.isAppearanceLightNavigationBars(), window.getStatusBarColor(), window.getNavigationBarColor());
    }
    int purple = Color.parseColor(PURPLE);
    // Drawable novo: setBackgroundColor alteraria o que foi guardado.
    decor.setBackground(new ColorDrawable(purple));
    window.setStatusBarColor(purple);
    window.setNavigationBarColor(purple);
    bars.setAppearanceLightStatusBars(false);
    bars.setAppearanceLightNavigationBars(false);
  }

  /**
   * Numa mudança de configuração o app (plugins SystemBars e StatusBar) repinta só o fundo e os ícones. As cores das
   * barras continuam com o roxo da capa, então valem as guardadas quando ela subiu.
   */
  private Bars afterAppRepaint(Bars kept) {
    Window window = activity.getWindow();
    View decor = window.getDecorView();
    Drawable background = decor.getBackground();
    // Fundo ainda roxo: ninguém repintou, o que está na tela é da capa. Compara a cor porque setBackgroundColor
    // altera o ColorDrawable que já está lá, em vez de trocar.
    if (background instanceof ColorDrawable && ((ColorDrawable) background).getColor() == Color.parseColor(PURPLE)) {
      return kept;
    }
    WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(window, decor);
    return new Bars(background, bars.isAppearanceLightStatusBars(), bars.isAppearanceLightNavigationBars(),
        kept.statusColor, kept.navigationColor);
  }

  @SuppressWarnings("deprecation")
  private void restoreBars() {
    if (barsBefore == null) return;
    Window window = activity.getWindow();
    View decor = window.getDecorView();
    WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(window, decor);
    decor.setBackground(barsBefore.background);
    window.setStatusBarColor(barsBefore.statusColor);
    window.setNavigationBarColor(barsBefore.navigationColor);
    bars.setAppearanceLightStatusBars(barsBefore.lightStatus);
    bars.setAppearanceLightNavigationBars(barsBefore.lightNavigation);
    barsBefore = null;
  }

  private void release() {
    session.locked = false;
    if (cover == null) return;
    ((ViewGroup) cover.getParent()).removeView(cover);
    cover = null;
    back.remove();
    hidePage(false);
    restoreBars();
  }

  /** Leitor de tela e teclado físico também não alcançam a página coberta. A WebView nasce focável. */
  private void hidePage(boolean hide) {
    if (activity.getBridge() == null) return;
    View page = activity.getBridge().getWebView();
    if (hide) page.clearFocus();
    page.setFocusable(!hide);
    page.setFocusableInTouchMode(!hide);
    page.setImportantForAccessibility(
        hide ? View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS : View.IMPORTANT_FOR_ACCESSIBILITY_AUTO);
  }

  private int dp(int v) {
    return Math.round(v * activity.getResources().getDisplayMetrics().density);
  }
}
