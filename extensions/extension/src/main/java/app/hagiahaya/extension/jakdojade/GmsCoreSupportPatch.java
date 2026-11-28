package app.hagiahaya.extension.jakdojade;

import android.app.Activity;
import android.content.ContentProvider;

import app.hagiahaya.extension.shared.GmsCoreSupport;

@SuppressWarnings("unused")
public final class GmsCoreSupportPatch {

    /**
     * Injection point. Called when the launcher activity is created.
     * Jakdojade gets the location only through Google Play services, so through GmsCore.
     */
    public static void checkGmsCore(Activity activity) {
        GmsCoreSupport.checkGmsCore(activity, "Jakdojade", "Jakdojade", true);
    }

    /**
     * Injection point. Called before Firebase initializes.
     */
    public static void resetPushRegistration(ContentProvider firebaseInitProvider) {
        GmsCoreSupport.resetPushRegistration(firebaseInitProvider.getContext());
    }
}
