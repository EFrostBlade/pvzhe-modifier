package com.pvzher.wscontrol;

import android.annotation.TargetApi;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.service.quicksettings.Tile;
import android.service.quicksettings.TileService;

/** System quick-settings entry point for opening or collapsing the overlay. */
@TargetApi(Build.VERSION_CODES.N)
public final class OverlayQuickSettingsTileService extends TileService {
    @Override
    public void onStartListening() {
        super.onStartListening();
        refreshTile();
    }

    @Override
    public void onClick() {
        super.onClick();
        if (!Settings.canDrawOverlays(this)) {
            Intent intent = new Intent(
                    Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:" + getPackageName())
            );
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
            return;
        }
        if (OverlayControlService.isRunning()) {
            OverlayControlService.requestToggle(this);
        } else {
            OverlayControlService.start(this);
        }
        refreshTile();
    }

    private void refreshTile() {
        Tile tile = getQsTile();
        if (tile == null) return;
        boolean running = OverlayControlService.isRunning();
        tile.setState(running ? Tile.STATE_ACTIVE : Tile.STATE_INACTIVE);
        tile.setLabel(getString(running
                ? R.string.quick_settings_tile_active_label
                : R.string.quick_settings_tile_label));
        tile.updateTile();
    }
}
