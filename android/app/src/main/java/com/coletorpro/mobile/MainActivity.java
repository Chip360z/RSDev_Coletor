package com.coletorpro.mobile;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
  @Override
  public void onCreate(Bundle savedInstanceState) {
    registerPlugin(WifiConnectPlugin.class);
    super.onCreate(savedInstanceState);
  }
}
