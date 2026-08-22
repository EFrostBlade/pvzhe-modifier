package com.pvzher.wscontrol;

import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.SocketException;
import java.util.ArrayList;
import java.util.Enumeration;
import java.util.LinkedHashSet;
import java.util.List;

/** Collects bounded private IPv4 targets for the WebView WS discovery flow. */
final class LanScanDiscovery {
    static final class Network {
        final String name;
        final String address;
        final String netmask;
        final int prefixLength;
        final int scanPrefix;
        final List<String> hosts;

        Network(
                String name,
                String address,
                String netmask,
                int prefixLength,
                int scanPrefix,
                List<String> hosts
        ) {
            this.name = name;
            this.address = address;
            this.netmask = netmask;
            this.prefixLength = prefixLength;
            this.scanPrefix = scanPrefix;
            this.hosts = hosts;
        }
    }

    static final class Result {
        final List<Network> networks;
        final List<String> hosts;

        Result(List<Network> networks, List<String> hosts) {
            this.networks = networks;
            this.hosts = hosts;
        }
    }

    private LanScanDiscovery() {
    }

    static Result collect() {
        List<Network> networks = new ArrayList<>();
        LinkedHashSet<String> allHosts = new LinkedHashSet<>();
        try {
            Enumeration<NetworkInterface> interfaces = NetworkInterface.getNetworkInterfaces();
            if (interfaces != null) {
                while (interfaces.hasMoreElements()) {
                    NetworkInterface networkInterface = interfaces.nextElement();
                    if (!networkInterface.isUp() || networkInterface.isLoopback()) continue;
                    for (InterfaceAddress interfaceAddress : networkInterface.getInterfaceAddresses()) {
                        InetAddress address = interfaceAddress.getAddress();
                        if (!(address instanceof Inet4Address)
                                || address.isLoopbackAddress()
                                || address.isLinkLocalAddress()) continue;

                        String addressText = address.getHostAddress();
                        if (!isPrivateIpv4(addressText)) continue;
                        short prefixLengthValue = interfaceAddress.getNetworkPrefixLength();
                        if (prefixLengthValue <= 0 || prefixLengthValue > 32) continue;

                        int prefixLength = prefixLengthValue;
                        int scanPrefix = Math.max(prefixLength, 24);
                        long addressValue = ipv4ToLong(addressText);
                        long mask = prefixMask(scanPrefix);
                        long network = addressValue & mask;
                        long hostCount = 1L << (32 - scanPrefix);
                        long firstHost = hostCount > 2 ? network + 1 : network;
                        long lastHost = hostCount > 2
                                ? network + hostCount - 2
                                : network + hostCount - 1;

                        LinkedHashSet<String> networkHosts = new LinkedHashSet<>();
                        addHost(networkHosts, allHosts, addressText);
                        for (long value = firstHost; value <= lastHost; value++) {
                            addHost(networkHosts, allHosts, longToIpv4(value));
                        }

                        networks.add(new Network(
                                networkInterface.getName(),
                                addressText,
                                prefixToNetmask(scanPrefix),
                                prefixLength,
                                scanPrefix,
                                new ArrayList<>(networkHosts)
                        ));
                    }
                }
            }
        } catch (SocketException ignored) {
            // An empty result lets the UI report discovery unavailable without failing the bridge.
        }
        return new Result(networks, new ArrayList<>(allHosts));
    }

    static boolean isPrivateIpv4(String address) {
        String[] parts = address.split("\\.");
        if (parts.length != 4) return false;
        try {
            int first = Integer.parseInt(parts[0]);
            int second = Integer.parseInt(parts[1]);
            return first == 10
                    || (first == 172 && second >= 16 && second <= 31)
                    || (first == 192 && second == 168)
                    || (first == 169 && second == 254);
        } catch (NumberFormatException ignored) {
            return false;
        }
    }

    static String prefixToNetmask(int prefixLength) {
        long mask = prefixMask(Math.max(0, Math.min(32, prefixLength)));
        return ((mask >>> 24) & 255) + "."
                + ((mask >>> 16) & 255) + "."
                + ((mask >>> 8) & 255) + "."
                + (mask & 255);
    }

    private static void addHost(
            LinkedHashSet<String> networkHosts,
            LinkedHashSet<String> allHosts,
            String host
    ) {
        networkHosts.add(host);
        allHosts.add(host);
    }

    private static long ipv4ToLong(String address) {
        long value = 0;
        for (String part : address.split("\\.")) {
            value = (value << 8) | Integer.parseInt(part);
        }
        return value & 0xffffffffL;
    }

    private static long prefixMask(int prefixLength) {
        if (prefixLength <= 0) return 0;
        if (prefixLength >= 32) return 0xffffffffL;
        return (0xffffffffL << (32 - prefixLength)) & 0xffffffffL;
    }

    private static String longToIpv4(long value) {
        return ((value >>> 24) & 255) + "."
                + ((value >>> 16) & 255) + "."
                + ((value >>> 8) & 255) + "."
                + (value & 255);
    }
}
