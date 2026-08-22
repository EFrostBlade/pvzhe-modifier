package com.pvzher.wscontrol;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class HttpRangeDownloadTest {
    @Test
    public void partialResponseAppendsOnlyWhenItsStartMatchesTheStagingFile() throws Exception {
        HttpRangeDownload.ResponsePlan plan = HttpRangeDownload.plan(
                1024,
                206,
                "bytes 1024-2047/4096",
                1024
        );

        assertTrue(plan.append);
        assertEquals(1024, plan.completedBefore);
        assertEquals(4096, plan.totalBytes);
    }

    @Test
    public void fullResponseRestartsWhenTheServerIgnoresRange() throws Exception {
        HttpRangeDownload.ResponsePlan plan = HttpRangeDownload.plan(1024, 200, null, 4096);

        assertFalse(plan.append);
        assertEquals(0, plan.completedBefore);
        assertEquals(4096, plan.totalBytes);
    }

    @Test
    public void invalidPartialResponseRequestsACleanRetry() {
        assertTrue(HttpRangeDownload.shouldRestartFromZero(
                1024,
                206,
                "bytes 0-1023/4096",
                1024
        ));
    }

    @Test
    public void rangeNotSatisfiableRequestsACleanRetry() {
        assertTrue(HttpRangeDownload.shouldRestartFromZero(1024, 416, "bytes */1024", 0));
    }
}
