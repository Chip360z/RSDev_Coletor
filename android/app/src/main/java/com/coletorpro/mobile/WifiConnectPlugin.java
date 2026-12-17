package com.coletorpro.mobile;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.net.wifi.ScanResult;
import android.net.wifi.WifiConfiguration;
import android.net.wifi.WifiInfo;
import android.net.wifi.WifiManager;
import android.net.wifi.WifiNetworkSpecifier;
import android.net.wifi.WifiNetworkSuggestion;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.WindowManager;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@CapacitorPlugin(
  name = "WifiConnect",
  permissions = {
    @Permission(alias = "location", strings = { Manifest.permission.ACCESS_FINE_LOCATION })
  }
)
public class WifiConnectPlugin extends Plugin {
  private ConnectivityManager.NetworkCallback activeCallback;

  @PluginMethod
  public void scanWifiNetworks(PluginCall call) {
    if (getPermissionState("location") != PermissionState.GRANTED) {
      requestPermissionForAlias("location", call, "locationPermsCallback");
      return;
    }
    performScan(call);
  }

  @PermissionCallback
  private void locationPermsCallback(PluginCall call) {
    if (getPermissionState("location") == PermissionState.GRANTED) {
      performScan(call);
    } else {
      call.reject("Permissao de localizacao necessaria para procurar redes Wi-Fi.");
    }
  }

  @SuppressWarnings("MissingPermission")
  private void performScan(PluginCall call) {
    try {
      WifiManager wifiManager = (WifiManager) getContext().getApplicationContext().getSystemService(Context.WIFI_SERVICE);
      if (wifiManager == null) {
        call.reject("Servico Wi-Fi indisponivel neste aparelho.");
        return;
      }
      if (!wifiManager.isWifiEnabled()) {
        call.reject("Ative o Wi-Fi do celular para procurar redes proximas.");
        return;
      }

      wifiManager.startScan();
      List<ScanResult> results = wifiManager.getScanResults();
      Map<String, ScanResult> bestBySsid = new LinkedHashMap<>();
      if (results != null) {
        for (ScanResult r : results) {
          if (r.SSID == null || r.SSID.trim().isEmpty()) continue;
          ScanResult prev = bestBySsid.get(r.SSID);
          if (prev == null || r.level > prev.level) {
            bestBySsid.put(r.SSID, r);
          }
        }
      }

      List<ScanResult> sorted = new ArrayList<>(bestBySsid.values());
      Collections.sort(sorted, (a, b) -> Integer.compare(b.level, a.level));

      JSArray arr = new JSArray();
      for (ScanResult r : sorted) {
        JSObject item = new JSObject();
        item.put("ssid", r.SSID);
        item.put("level", WifiManager.calculateSignalLevel(r.level, 5));
        String caps = r.capabilities == null ? "" : r.capabilities.toUpperCase();
        boolean secured = caps.contains("WPA") || caps.contains("WEP") || caps.contains("PSK") || caps.contains("SAE");
        item.put("secured", secured);
        arr.put(item);
      }

      JSObject ret = new JSObject();
      ret.put("networks", arr);
      call.resolve(ret);
    } catch (Exception ex) {
      call.reject("Erro ao buscar redes Wi-Fi: " + ex.getMessage());
    }
  }

  @SuppressWarnings("MissingPermission")
  @PluginMethod
  public void getWifiStatus(PluginCall call) {
    try {
      WifiManager wm = (WifiManager) getContext().getApplicationContext().getSystemService(Context.WIFI_SERVICE);
      if (wm == null || !wm.isWifiEnabled()) {
        JSObject ret = new JSObject();
        ret.put("connected", false);
        ret.put("ssid", "");
        ret.put("localIp", "");
        call.resolve(ret);
        return;
      }
      WifiInfo info = wm.getConnectionInfo();
      String rawSsid = info != null && info.getSSID() != null ? info.getSSID() : "";
      String cleanSsid = rawSsid.replaceAll("^\"|\"$", "");
      if ("<unknown ssid>".equalsIgnoreCase(cleanSsid)) cleanSsid = "";
      int ipInt = info != null ? info.getIpAddress() : 0;
      String ipStr = ipInt != 0
        ? String.format("%d.%d.%d.%d", (ipInt & 0xff), (ipInt >> 8 & 0xff), (ipInt >> 16 & 0xff), (ipInt >> 24 & 0xff))
        : "";
      JSObject ret = new JSObject();
      ret.put("connected", !ipStr.isEmpty());
      ret.put("ssid", cleanSsid);
      ret.put("localIp", ipStr);
      call.resolve(ret);
    } catch (Exception ex) {
      JSObject ret = new JSObject();
      ret.put("connected", false);
      ret.put("ssid", "");
      ret.put("localIp", "");
      call.resolve(ret);
    }
  }

  @SuppressWarnings("MissingPermission")
  @PluginMethod
  public void connectToWifi(PluginCall call) {
    String ssid = call.getString("ssid", "").trim();
    String password = call.getString("password", "");
    if (ssid.isEmpty()) {
      call.reject("Informe o nome da rede Wi-Fi.");
      return;
    }

    try {
      WifiManager wmCheck = (WifiManager) getContext().getApplicationContext().getSystemService(Context.WIFI_SERVICE);
      if (wmCheck != null && wmCheck.isWifiEnabled()) {
        WifiInfo cur = wmCheck.getConnectionInfo();
        String curSsid = cur != null && cur.getSSID() != null ? cur.getSSID().replaceAll("^\"|\"$", "") : "";
        if (ssid.equals(curSsid) && cur.getIpAddress() != 0) {
          JSObject ret = new JSObject();
          ret.put("connected", true);
          ret.put("ssid", ssid);
          ret.put("alreadyConnected", true);
          call.resolve(ret);
          return;
        }
      }
    } catch (Exception ignored) {}

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      try {
        WifiManager wmSug = (WifiManager) getContext().getApplicationContext().getSystemService(Context.WIFI_SERVICE);
        if (wmSug != null) {
          WifiNetworkSuggestion.Builder sug = new WifiNetworkSuggestion.Builder().setSsid(ssid);
          if (password != null && !password.isEmpty()) {
            sug.setWpa2Passphrase(password);
          }
          wmSug.addNetworkSuggestions(Collections.singletonList(sug.build()));
        }

        ConnectivityManager cm = (ConnectivityManager) getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) {
          call.reject("ConnectivityManager indisponivel.");
          return;
        }
        if (activeCallback != null) {
          try { cm.unregisterNetworkCallback(activeCallback); } catch (Exception ignored) {}
          activeCallback = null;
        }

        WifiNetworkSpecifier.Builder specBuilder = new WifiNetworkSpecifier.Builder().setSsid(ssid);
        if (password != null && !password.isEmpty()) {
          specBuilder.setWpa2Passphrase(password);
        }
        NetworkRequest request = new NetworkRequest.Builder()
          .addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
          .setNetworkSpecifier(specBuilder.build())
          .build();

        final boolean[] settled = { false };
        Handler handler = new Handler(Looper.getMainLooper());
        ConnectivityManager.NetworkCallback cb = new ConnectivityManager.NetworkCallback() {
          @Override
          public void onAvailable(Network network) {
            if (settled[0]) return;
            settled[0] = true;
            cm.bindProcessToNetwork(network);
            JSObject ret = new JSObject();
            ret.put("connected", true);
            ret.put("ssid", ssid);
            call.resolve(ret);
          }

          @Override
          public void onUnavailable() {
            if (settled[0]) return;
            settled[0] = true;
            call.reject("Nao foi possivel conectar na rede " + ssid + ". Verifique a senha ou conecte pelo painel Wi-Fi.");
          }
        };
        activeCallback = cb;
        cm.requestNetwork(request, cb);
        handler.postDelayed(() -> {
          if (!settled[0]) {
            settled[0] = true;
            call.reject("Tempo esgotado. Confirme a conexao no aviso do Android ou conecte pelo painel Wi-Fi.");
          }
        }, 30000);
      } catch (Exception ex) {
        call.reject("Erro ao conectar no Wi-Fi: " + ex.getMessage());
      }
      return;
    }

    try {
      WifiManager wifiManager = (WifiManager) getContext().getApplicationContext().getSystemService(Context.WIFI_SERVICE);
      WifiConfiguration conf = new WifiConfiguration();
      conf.SSID = '"' + ssid + '"';
      if (password != null && !password.isEmpty()) {
        conf.preSharedKey = '"' + password + '"';
      } else {
        conf.allowedKeyManagement.set(WifiConfiguration.KeyMgmt.NONE);
      }
      int netId = wifiManager.addNetwork(conf);
      if (netId == -1) {
        call.reject("Nao foi possivel configurar a rede " + ssid + ".");
        return;
      }
      wifiManager.disconnect();
      wifiManager.enableNetwork(netId, true);
      wifiManager.reconnect();
      JSObject ret = new JSObject();
      ret.put("connected", true);
      ret.put("ssid", ssid);
      call.resolve(ret);
    } catch (Exception ex) {
      call.reject("Erro ao conectar no Wi-Fi: " + ex.getMessage());
    }
  }

  @PluginMethod
  public void useMobileData(PluginCall call) {
    try {
      ConnectivityManager cm = (ConnectivityManager) getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
      if (cm != null) {
        if (activeCallback != null) {
          try { cm.unregisterNetworkCallback(activeCallback); } catch (Exception ignored) {}
          activeCallback = null;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
          cm.bindProcessToNetwork(null);
        }
      }
      JSObject ret = new JSObject();
      ret.put("ok", true);
      call.resolve(ret);
    } catch (Exception ex) {
      call.reject("Erro ao alternar para dados moveis: " + ex.getMessage());
    }
  }

  @PluginMethod
  public void setScreenshotProtection(PluginCall call) {
    boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", true));
    if (getActivity() == null) {
      call.reject("Activity indisponivel.");
      return;
    }
    getActivity().runOnUiThread(() -> {
      if (enabled) {
        getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
      } else {
        getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
      }
      JSObject ret = new JSObject();
      ret.put("protected", enabled);
      call.resolve(ret);
    });
  }

  @PluginMethod
  public void openWifiSettings(PluginCall call) {
    Intent intent = new Intent(Settings.ACTION_WIFI_SETTINGS);
    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    getContext().startActivity(intent);
    call.resolve();
  }
}
