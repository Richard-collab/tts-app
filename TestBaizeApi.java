import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.UUID;

/**
 * 测试脚本：Java 调用测试环境 Baize API
 * 运行：javac TestBaizeApi.java && java TestBaizeApi
 * （需要 Java 11+）
 */
public class TestBaizeApi {

    private static final String BASE_URL = "http://192.168.23.85:8860";
    private static final String LOGIN_URL = BASE_URL + "/market/AiSpeech/admin/login";
    private static final String SCRIPTS_URL = BASE_URL + "/market/AiSpeech/scriptEditor/findAllScriptInPermission";

    private static final HttpClient CLIENT = HttpClient.newHttpClient();

    public static void main(String[] args) throws Exception {
        String token = login("admin", "admin");
        System.out.println("获取到的 token: " + token);

        String scriptsJson = fetchScripts(token);
        System.out.println("话术列表响应: " + scriptsJson);
    }

    /**
     * 登录接口：POST multipart/form-data
     */
    private static String login(String account, String password) throws Exception {
        String boundary = UUID.randomUUID().toString();

        StringBuilder body = new StringBuilder();
        body.append("--").append(boundary).append("\r\n");
        body.append("Content-Disposition: form-data; name=\"account\"\r\n\r\n");
        body.append(account).append("\r\n");

        body.append("--").append(boundary).append("\r\n");
        body.append("Content-Disposition: form-data; name=\"password\"\r\n\r\n");
        body.append(password).append("\r\n");
        body.append("--").append(boundary).append("--").append("\r\n");

        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(LOGIN_URL))
                .header("Content-Type", "multipart/form-data; boundary=" + boundary)
                .POST(HttpRequest.BodyPublishers.ofString(body.toString(), StandardCharsets.UTF_8))
                .build();

        HttpResponse<String> response = CLIENT.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        System.out.println("登录响应状态: " + response.statusCode());
        System.out.println("登录响应体: " + response.body());

        if (response.statusCode() != 200) {
            throw new RuntimeException("登录失败: " + response.statusCode());
        }

        // 简单从 JSON 里提取 token："token":"xxxxx"
        String bodyStr = response.body();
        String tokenKey = "\"token\":\"";
        int start = bodyStr.indexOf(tokenKey);
        if (start == -1) {
            throw new RuntimeException("登录响应中未找到 token");
        }
        start += tokenKey.length();
        int end = bodyStr.indexOf("\"", start);
        return bodyStr.substring(start, end);
    }

    /**
     * 话术列表接口：POST application/json
     */
    private static String fetchScripts(String token) throws Exception {
        String endTime = LocalDateTime.now().plusDays(1)
                .withHour(23).withMinute(59).withSecond(59)
                .format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss"));

        String jsonBody = String.format(
                "{\"status\":\"EDIT\",\"startTime\":\"2010-01-01 00:00:00\",\"endTime\":\"%s\"}",
                endTime
        );

        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(SCRIPTS_URL))
                .header("Content-Type", "application/json")
                .header("token", token)
                .POST(HttpRequest.BodyPublishers.ofString(jsonBody, StandardCharsets.UTF_8))
                .build();

        HttpResponse<String> response = CLIENT.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        System.out.println("话术列表响应状态: " + response.statusCode());

        if (response.statusCode() != 200) {
            throw new RuntimeException("获取话术列表失败: " + response.statusCode());
        }

        return response.body();
    }
}
