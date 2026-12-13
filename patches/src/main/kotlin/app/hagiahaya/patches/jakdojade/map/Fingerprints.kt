package app.hagiahaya.patches.jakdojade.map

import app.morphe.patcher.Fingerprint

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
