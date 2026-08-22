package com.pvzher.wscontrol;

import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Locale;

/** Validates the minimal stable Godot PCK identity before replacing the live Mod. */
final class PckFileValidator {
    private static final byte[] MAGIC = new byte[] { 'G', 'D', 'P', 'C' };

    private PckFileValidator() {
    }

    static boolean hasPckExtension(String name) {
        return name != null && name.trim().toLowerCase(Locale.ROOT).endsWith(".pck");
    }

    static boolean hasGodotPackMagic(byte[] bytes, int length) {
        if (bytes == null || length < MAGIC.length) return false;
        for (int index = 0; index < MAGIC.length; index++) {
            if (bytes[index] != MAGIC[index]) return false;
        }
        return true;
    }

    static boolean isGodotPack(InputStream input) throws IOException {
        if (input == null) return false;
        byte[] header = new byte[MAGIC.length];
        int offset = 0;
        while (offset < header.length) {
            int count = input.read(header, offset, header.length - offset);
            if (count <= 0) break;
            offset += count;
        }
        return hasGodotPackMagic(header, offset);
    }

    static boolean isGodotPack(File file) throws IOException {
        if (file == null || !file.isFile()) return false;
        try (InputStream input = new FileInputStream(file)) {
            return isGodotPack(input);
        }
    }
}
