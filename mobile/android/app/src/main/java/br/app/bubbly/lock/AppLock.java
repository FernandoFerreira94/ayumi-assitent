package br.app.bubbly.lock;

import android.app.KeyguardManager;
import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.os.Build;
import android.os.SystemClock;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.inputmethod.InputMethodManager;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import androidx.activity.OnBackPressedCallback;
import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager.Authenticators;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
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
    if (session.locked || due()) cover();
    applyRecents();
  }

  public void onStart() {
    started = true;
    dropIfInsecure();
    if (pending != null) return;
    if (cover == null && session.away.leftAt() >= 0 && due()) cover();
    if (cover != null && !session.asked) {
      // Depois do resume: antes disso o androidx pode ignorar o pedido.
      cover.post(() -> {
        if (started && cover != null && !session.asked) unlock();
      });
    }
  }

  public void onStop() {
    started = false;
    session.away.stopped(SystemClock.elapsedRealtime(), pending != null);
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

  private boolean due() {
    return LockPolicy.shouldLock(store.open(), secure(), session.away.leftAt(), SystemClock.elapsedRealtime());
  }

  private void answer(boolean confirmed) {
    session.away.answered(confirmed);
    Consumer<Boolean> done = pending;
    if (done == null) return;
    pending = null;
    done.accept(confirmed);
    // Saiu com o pedido aberto e voltou depois da carência.
    if (!confirmed && started && cover == null && session.away.leftAt() >= 0 && due()) cover();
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
    frame.setBackgroundColor(Color.parseColor("#6D4AFF"));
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
    button.setTextColor(Color.parseColor("#6D4AFF"));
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
  }

  private void release() {
    session.locked = false;
    if (cover == null) return;
    ((ViewGroup) cover.getParent()).removeView(cover);
    cover = null;
    back.remove();
    hidePage(false);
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
