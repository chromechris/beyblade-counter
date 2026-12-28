package com.chromechris.spintelligence;

import android.os.Bundle;
import android.os.Environment;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;
import java.io.File;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // "Find it by photo": Capacitor leaves pictures taken with the camera in the app's private folder. Do not keep them.
        File[] shots = null;
        File dir = getExternalFilesDir(Environment.DIRECTORY_PICTURES);
        if (dir != null) shots = dir.listFiles();
        if (shots != null) for (File f : shots) f.delete();
        // Back steps through the web app's own history (close a file, previous target) before it leaves the app.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView view = getBridge() != null ? getBridge().getWebView() : null;
                if (view != null && view.canGoBack()) view.goBack();
                else moveTaskToBack(true);
            }
        });
    }
}
