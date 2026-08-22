package com.pvzher.wscontrol;

import java.io.IOException;

/** HTTP Range response validation kept separate from Android networking for JVM coverage. */
final class HttpRangeDownload {
    private HttpRangeDownload() {
    }

    static ResponsePlan plan(
            long existingBytes,
            int responseCode,
            String contentRange,
            long contentLength
    ) throws IOException {
        if (existingBytes < 0) throw new IOException("暂存文件大小无效");

        if (responseCode == 200) {
            return new ResponsePlan(false, 0, contentLength);
        }
        if (responseCode != 206) {
            throw new IOException("不支持的下载响应 HTTP " + responseCode);
        }

        ContentRange range = parseContentRange(contentRange);
        long expectedStart = existingBytes;
        if (range.start != expectedStart) {
            throw new IOException("续传响应起点不匹配，期望 " + expectedStart + "，实际 " + range.start);
        }
        long total = range.totalBytes >= 0 ? range.totalBytes : contentLength;
        if (total >= 0 && total < range.end + 1) {
            throw new IOException("续传响应总长度无效");
        }
        return new ResponsePlan(existingBytes > 0, existingBytes, total);
    }

    static boolean shouldRestartFromZero(
            long existingBytes,
            int responseCode,
            String contentRange,
            long contentLength
    ) {
        if (existingBytes <= 0) return false;
        if (responseCode == 416) return true;
        try {
            plan(existingBytes, responseCode, contentRange, contentLength);
            return false;
        } catch (IOException ignored) {
            return responseCode == 206;
        }
    }

    private static ContentRange parseContentRange(String value) throws IOException {
        if (value == null) throw new IOException("续传响应缺少 Content-Range");
        String text = value.trim();
        if (!text.startsWith("bytes ")) throw new IOException("续传 Content-Range 格式无效");

        String[] totalParts = text.substring("bytes ".length()).split("/", 2);
        if (totalParts.length != 2) throw new IOException("续传 Content-Range 格式无效");
        String[] rangeParts = totalParts[0].split("-", 2);
        if (rangeParts.length != 2) throw new IOException("续传 Content-Range 范围无效");
        try {
            long start = Long.parseLong(rangeParts[0]);
            long end = Long.parseLong(rangeParts[1]);
            long total = "*".equals(totalParts[1]) ? -1 : Long.parseLong(totalParts[1]);
            if (start < 0 || end < start || (total >= 0 && total <= end)) {
                throw new IOException("续传 Content-Range 范围无效");
            }
            return new ContentRange(start, end, total);
        } catch (NumberFormatException error) {
            throw new IOException("续传 Content-Range 数值无效", error);
        }
    }

    static final class ResponsePlan {
        final boolean append;
        final long completedBefore;
        final long totalBytes;

        ResponsePlan(boolean append, long completedBefore, long totalBytes) {
            this.append = append;
            this.completedBefore = completedBefore;
            this.totalBytes = totalBytes;
        }
    }

    private static final class ContentRange {
        final long start;
        final long end;
        final long totalBytes;

        ContentRange(long start, long end, long totalBytes) {
            this.start = start;
            this.end = end;
            this.totalBytes = totalBytes;
        }
    }
}
