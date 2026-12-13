package com.tenard2.armoryforge;

import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebViewClient;
import java.util.Locale;

/**
 * Capacitor 로컬 서버는 .glb .hdr .fbx 의 MIME을 비우는 경우가 있다.
 * MIME이 null이면 WebView가 응답을 버리고 https://localhost 로 다시 나가 모델 로드가 실패한다.
 */
public class ArmoryWebViewClient extends BridgeWebViewClient {

    public ArmoryWebViewClient(Bridge bridge) {
        super(bridge);
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        WebResourceResponse response = super.shouldInterceptRequest(view, request);
        if (response == null || request == null || request.getUrl() == null) {
            return response;
        }
        String override = mimeFor(request.getUrl().getPath());
        if (override == null || override.equals(response.getMimeType())) {
            return response;
        }
        String reason = response.getReasonPhrase();
        if (reason == null || reason.isEmpty()) {
            reason = response.getStatusCode() == 206 ? "Partial Content" : "OK";
        }
        return new WebResourceResponse(
            override,
            response.getEncoding(),
            response.getStatusCode(),
            reason,
            response.getResponseHeaders(),
            response.getData()
        );
    }

    static String mimeFor(String path) {
        if (path == null) {
            return null;
        }
        String lower = path.toLowerCase(Locale.US);
        int query = lower.indexOf('?');
        if (query >= 0) {
            lower = lower.substring(0, query);
        }
        if (lower.endsWith(".glb")) return "model/gltf-binary";
        if (lower.endsWith(".gltf")) return "model/gltf+json";
        if (lower.endsWith(".fbx")) return "application/octet-stream";
        if (lower.endsWith(".hdr")) return "application/octet-stream";
        if (lower.endsWith(".bin")) return "application/octet-stream";
        if (lower.endsWith(".mp3")) return "audio/mpeg";
        if (lower.endsWith(".wasm")) return "application/wasm";
        return null;
    }
}
