package br.app.bubbly.widget;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import org.json.JSONObject;

/** Busca a agenda e decide o que fazer com a resposta. A chave nunca vai para log nem para mensagem de erro. */
final class WidgetHttp {
  enum Outcome { SAVE, UNLINK, KEEP }

  static final class Response {
    final int status;
    /** null = corpo grande demais ou ilegível. */
    final String body;

    Response(int status, String body) {
      this.status = status;
      this.body = body;
    }
  }

  private static final int TIMEOUT_MS = 10_000;
  private static final int MAX_BYTES = 256 * 1024;

  private WidgetHttp() {}

  /**
   * 200 com agenda válida grava; 401 "desligado" desfaz o vínculo. Todo o resto (HTML de Wi-Fi com 200, 401 sem o
   * JSON do servidor, redirecionamento, 429, 5xx) mantém a última agenda.
   */
  static Outcome decide(int status, String body) {
    if (body == null) return Outcome.KEEP;
    if (status == 200) {
      try {
        WidgetAgenda.parse(body);
        return Outcome.SAVE;
      } catch (Exception e) {
        return Outcome.KEEP;
      }
    }
    if (status == 401) {
      try {
        return "desligado".equals(new JSONObject(body).optString("erro")) ? Outcome.UNLINK : Outcome.KEEP;
      } catch (Exception e) {
        return Outcome.KEEP;
      }
    }
    return Outcome.KEEP;
  }

  /**
   * Valida o endereço do servidor que o app vai guardar junto da chave. Sem userinfo, caminho, query nem fragmento.
   * Release: só https no mesmo host (e porta) do servidor do app. Debug: também http em localhost/10.0.2.2.
   * Devolve scheme://host[:porta] normalizado, ou null se não é confiável.
   */
  static String trustedBase(String base, String serverUrl, boolean debug) {
    try {
      URI u = new URI(base);
      String scheme = u.getScheme();
      String host = u.getHost();
      if (scheme == null || host == null || u.getUserInfo() != null) return null;
      if (u.getRawQuery() != null || u.getRawFragment() != null) return null;
      String path = u.getRawPath();
      if (path != null && !path.isEmpty() && !"/".equals(path)) return null;
      int port = u.getPort();
      boolean ok = false;
      if ("https".equalsIgnoreCase(scheme) && serverUrl != null) {
        URI s = new URI(serverUrl);
        ok = "https".equalsIgnoreCase(s.getScheme()) && host.equalsIgnoreCase(s.getHost())
            && (port == -1 || port == s.getPort() || (s.getPort() == -1 && port == 443));
      } else if (debug && "http".equalsIgnoreCase(scheme)) {
        ok = "localhost".equalsIgnoreCase(host) || "10.0.2.2".equals(host);
      }
      if (!ok) return null;
      return scheme.toLowerCase() + "://" + host.toLowerCase() + (port == -1 || (port == 443 && "https".equalsIgnoreCase(scheme)) ? "" : ":" + port);
    } catch (Exception e) {
      return null;
    }
  }

  /** Bloqueante: chamar fora da thread principal. Sem redirecionamento, para a chave não seguir para outro host. */
  static Response fetch(String baseUrl, String token) throws IOException {
    HttpURLConnection c = (HttpURLConnection) new URL(baseUrl + "/api/v1/widget/agenda").openConnection();
    try {
      c.setInstanceFollowRedirects(false);
      c.setConnectTimeout(TIMEOUT_MS);
      c.setReadTimeout(TIMEOUT_MS);
      c.setRequestMethod("GET");
      c.setRequestProperty("Authorization", "Bearer " + token);
      c.setRequestProperty("Accept", "application/json");
      int status = c.getResponseCode();
      InputStream in = status >= 400 ? c.getErrorStream() : c.getInputStream();
      return new Response(status, in == null ? "" : readCapped(in));
    } finally {
      c.disconnect();
    }
  }

  private static String readCapped(InputStream in) throws IOException {
    try {
      ByteArrayOutputStream out = new ByteArrayOutputStream();
      byte[] buf = new byte[8192];
      int n;
      while ((n = in.read(buf)) != -1) {
        out.write(buf, 0, n);
        if (out.size() > MAX_BYTES) return null;
      }
      return out.toString("UTF-8");
    } finally {
      in.close();
    }
  }
}
