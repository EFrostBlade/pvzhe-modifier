package com.pvzher.wscontrol;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Serializes the pure-Java LAN discovery result for either Android WebView. */
final class LanScanJson {
    private LanScanJson() {
    }

    static JSONObject serialize(LanScanDiscovery.Result discovery) throws JSONException {
        JSONArray networks = new JSONArray();
        for (LanScanDiscovery.Network network : discovery.networks) {
            JSONObject item = new JSONObject();
            item.put("name", network.name);
            item.put("address", network.address);
            item.put("netmask", network.netmask);
            item.put("prefixLength", network.prefixLength);
            item.put("scanPrefix", network.scanPrefix);
            item.put("hosts", new JSONArray(network.hosts));
            networks.put(item);
        }

        JSONObject result = new JSONObject();
        result.put("networks", networks);
        result.put("hosts", new JSONArray(discovery.hosts));
        return result;
    }
}
