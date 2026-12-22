package app.hagiahaya.patches.jakdojade.map

import app.morphe.patcher.Fingerprint
import app.morphe.patcher.literal
import app.morphe.patcher.methodCall

/**
 * setMapStyle(MapStyleOptions) of the Google Maps delegate proxy of the Google Play services Maps
 * library (play-services-maps). The app calls it, directly from its maps-compose layer, to apply
 * its own map style: it marshals the style to a Parcel and sends it to the map over Binder. The
 * generated proxy method is the only one in the app that takes a MapStyleOptions and returns void
 * (the public GoogleMap.setMapStyle wrapper returns boolean), so the signature identifies it.
 */
internal object SetMapStyleFingerprint : Fingerprint(
    returnType = "V",
    parameters = listOf("Lcom/google/android/gms/maps/model/MapStyleOptions;"),
)

/**
 * setMapType(int) of the same Maps-library delegate proxy. The maps-compose layer calls it to apply
 * the map type, including again on later updates. It writes the type to a Parcel and sends binder
 * transaction 0x10 (IGoogleMapDelegate.setMapType), which pins it among the proxy's other int
 * setters: the one that writes its int argument and then transacts 0x10.
 */
internal object SetMapTypeFingerprint : Fingerprint(
    returnType = "V",
    parameters = listOf("I"),
    filters = listOf(
        methodCall(definingClass = "Landroid/os/Parcel;", name = "writeInt"),
        literal(0x10),
    )
)
