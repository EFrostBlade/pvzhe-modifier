package com.pvzher.wscontrol;

final class SafModDirectory {
    static final String TREE_DOCUMENT_ID = "primary:PVZHybridR/Mods";
    static final String DISPLAY_PATH = "/sdcard/PVZHybridR/Mods/WsCheat.pck";

    private SafModDirectory() {
    }

    static boolean isExpectedTreeDocumentId(String documentId) {
        if (documentId == null) return false;
        String normalized = documentId.trim().replace('\\', '/');
        while (normalized.endsWith("/")) {
            normalized = normalized.substring(0, normalized.length() - 1);
        }
        return TREE_DOCUMENT_ID.equalsIgnoreCase(normalized);
    }
}
