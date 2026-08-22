package com.pvzher.wscontrol;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class NativeBridgeLanScanTest {
    @Test
    public void recognizesPrivateIpv4Ranges() {
        assertTrue(LanScanDiscovery.isPrivateIpv4("10.0.0.1"));
        assertTrue(LanScanDiscovery.isPrivateIpv4("172.16.0.1"));
        assertTrue(LanScanDiscovery.isPrivateIpv4("172.31.255.254"));
        assertTrue(LanScanDiscovery.isPrivateIpv4("192.168.2.199"));
        assertTrue(LanScanDiscovery.isPrivateIpv4("169.254.1.1"));

        assertFalse(LanScanDiscovery.isPrivateIpv4("172.15.0.1"));
        assertFalse(LanScanDiscovery.isPrivateIpv4("172.32.0.1"));
        assertFalse(LanScanDiscovery.isPrivateIpv4("8.8.8.8"));
        assertFalse(LanScanDiscovery.isPrivateIpv4("not-an-ip"));
    }

    @Test
    public void convertsPrefixLengthsToNetmasks() {
        assertEquals("0.0.0.0", LanScanDiscovery.prefixToNetmask(0));
        assertEquals("255.255.0.0", LanScanDiscovery.prefixToNetmask(16));
        assertEquals("255.255.255.0", LanScanDiscovery.prefixToNetmask(24));
        assertEquals("255.255.255.255", LanScanDiscovery.prefixToNetmask(32));
    }

    @Test
    public void collectedTargetsRemainBoundedAndDeduplicated() {
        LanScanDiscovery.Result result = LanScanDiscovery.collect();

        assertEquals(result.hosts.size(), result.hosts.stream().distinct().count());
        for (LanScanDiscovery.Network network : result.networks) {
            assertTrue(network.scanPrefix >= 24);
            assertTrue(network.scanPrefix <= 32);
            assertTrue(network.hosts.size() <= 256);
            assertTrue(network.hosts.contains(network.address));
        }
    }
}
