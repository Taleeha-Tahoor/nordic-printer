
/**
 * Zebra ZQ220 Plus Printer Screen
 * Uses raw SPP Bluetooth socket via react-native-zebra-bluetooth-printer
 *
 * Flow:
 *   1. Load paired devices via pairedDevices()
 *   2. Connect to printer via connectDevice(address) — opens persistent SPP socket
 *   3. Print via writeRaw(cpcl) — writes raw bytes, no SDK language override
 *   4. Disconnect via stopBluetooth()
 *
 * CPCL syntax for ZQ220 Plus (203 DPI):
 *   ! <offset> <h_dpi> <v_dpi> <label_height_dots> <qty>
 *   TEXT <font> <size> <x> <y> <text>
 *   PRINT
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  Button,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
  TextInput,
  Alert,
  Platform,
  PermissionsAndroid,
  NativeEventEmitter,
  NativeModules,
} from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';

interface PrinterDevice {
  id: string;
  name: string;
  address: string;
}

let ZebraPrinter: any = null;
let zebraPackageInstalled = false;

try {
  const mod = require('react-native-zebra-bluetooth-printer').default;
  zebraPackageInstalled = true;
  ZebraPrinter = mod;
} catch (e) {
  zebraPackageInstalled = false;
}

export default function PrinterScreen() {
  const [devices, setDevices] = useState<PrinterDevice[]>([]);
  const [selectedDevice, setSelectedDevice] = useState<PrinterDevice | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isConnected, setIsConnected] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const [customText, setCustomText] = useState('Hello World');
  const [status, setStatus] = useState('Ready');

  // Refs to resolve/reject the connectDevice promise from event callbacks
  const connectResolve = useRef<(() => void) | null>(null);
  const connectReject = useRef<((reason: string) => void) | null>(null);

  useEffect(() => {
    initBluetooth();
    return setupEventListeners();
  }, []);

  const initBluetooth = async () => {
    if (!ZebraPrinter) return;

    if (Platform.OS === 'android') {
      try {
        await PermissionsAndroid.requestMultiple([
          PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
          PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
          PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
        ]);
      } catch (e) {
        console.error('Permission error:', e);
      }
    }

    try {
      const enabled = await ZebraPrinter.isEnabledBluetooth();
      if (!enabled) {
        await ZebraPrinter.enableBluetooth();
      }
    } catch (e) {
      console.error('BT init error:', e);
    }
  };

  const setupEventListeners = () => {
    if (!ZebraPrinter || !NativeModules.RNZebraBluetoothPrinter) return () => {};

    const emitter = new NativeEventEmitter(NativeModules.RNZebraBluetoothPrinter);

    const deviceFoundSub = emitter.addListener('EVENT_DEVICE_FOUND', (event) => {
      try {
        const device = JSON.parse(event.device);
        setDevices(prev => {
          if (prev.some(d => d.address === device.address)) return prev;
          return [...prev, {
            id: device.address,
            name: device.name || 'Unknown Device',
            address: device.address,
          }];
        });
      } catch {}
    });

    const connectedSub = emitter.addListener('EVENT_CONNECTED', () => {
      setIsConnected(true);
      setIsConnecting(false);
      setStatus('Connected');
      connectResolve.current?.();
      connectResolve.current = null;
      connectReject.current = null;
    });

    const lostSub = emitter.addListener('EVENT_CONNECTION_LOST', () => {
      setIsConnected(false);
      setStatus('Connection lost');
    });

    const failedSub = emitter.addListener('EVENT_UNABLE_CONNECT', () => {
      setIsConnected(false);
      setIsConnecting(false);
      setStatus('Failed to connect');
      connectReject.current?.('Unable to connect to printer');
      connectResolve.current = null;
      connectReject.current = null;
    });

    return () => {
      deviceFoundSub.remove();
      connectedSub.remove();
      lostSub.remove();
      failedSub.remove();
    };
  };

  const loadPairedDevices = async () => {
    if (!ZebraPrinter) {
      Alert.alert(
        zebraPackageInstalled ? 'Native Build Required' : 'Module Missing',
        zebraPackageInstalled
          ? 'A native build is required. Run: bun android'
          : 'Package not installed. Run: bun add react-native-zebra-bluetooth-printer'
      );
      return;
    }
    setIsScanning(true);
    setStatus('Loading paired devices...');
    try {
      const paired = await ZebraPrinter.pairedDevices();
      const list: PrinterDevice[] = paired.map((d: any) => ({
        id: d.address,
        name: d.name || 'Unknown Device',
        address: d.address,
      }));
      setDevices(list);
      setStatus(list.length > 0
        ? `${list.length} paired device(s) found`
        : 'No paired devices. Pair via Android Bluetooth settings first.');
    } catch (e) {
      setStatus('Error loading paired devices');
      Alert.alert('Error', String(e));
    } finally {
      setIsScanning(false);
    }
  };

  const scanNearby = async () => {
    if (!ZebraPrinter) {
      Alert.alert(
        zebraPackageInstalled ? 'Native Build Required' : 'Module Missing',
        zebraPackageInstalled
          ? 'A native build is required. Run: bun android'
          : 'Package not installed. Run: bun add react-native-zebra-bluetooth-printer'
      );
      return;
    }
    setIsScanning(true);
    setDevices([]);
    setStatus('Scanning for nearby devices...');
    try {
      await ZebraPrinter.scanDevices();
      setStatus('Scan complete');
    } catch (e) {
      setStatus('Scan failed');
      Alert.alert('Scan Error', String(e));
    } finally {
      setIsScanning(false);
    }
  };

  // Open a persistent SPP socket to the printer.
  // EVENT_CONNECTED / EVENT_UNABLE_CONNECT fire to signal outcome.
  const connectPrinter = async () => {
    if (!selectedDevice || !ZebraPrinter) return;

    setIsConnecting(true);
    setStatus(`Connecting to ${selectedDevice.name}...`);

    try {
      await new Promise<void>((resolve, reject) => {
        connectResolve.current = resolve;
        connectReject.current = reject;
        ZebraPrinter.connectDevice(selectedDevice.address).catch(reject);
      });
    } catch (e) {
      setIsConnecting(false);
      setIsConnected(false);
      setStatus('Connection failed');
      Alert.alert('Connection Error', String(e));
    }
  };

  const disconnectPrinter = async () => {
    if (!ZebraPrinter) return;
    try {
      await ZebraPrinter.stopBluetooth();
    } catch (e) {
      console.error('Disconnect error:', e);
    } finally {
      setIsConnected(false);
      setStatus('Disconnected');
    }
  };

  // CPCL for ZQ220 Plus (203 DPI, 2-inch label)
  const generateCPCL = (text: string): string => {
    return (
      '! 0 203 203 406 1\r\n' +
      'TEXT 4 0 50 50 ' + text + '\r\n' +
      'PRINT\r\n'
    );
  };

  // Write raw CPCL bytes directly to the open SPP socket — bypasses Zebra SDK print path
  const printLabel = async () => {
    if (!selectedDevice) {
      Alert.alert('No Printer Selected', 'Please select a printer first');
      return;
    }
    if (!isConnected) {
      Alert.alert('Not Connected', 'Connect to the printer before printing');
      return;
    }
    if (!ZebraPrinter) {
      Alert.alert(
        zebraPackageInstalled ? 'Native Build Required' : 'Module Missing',
        zebraPackageInstalled
          ? 'A native build is required. Run: bun android'
          : 'Package not installed.'
      );
      return;
    }

    setIsPrinting(true);
    setStatus('Sending print job...');
    try {
      const cpcl = generateCPCL(customText);
      console.log('writeRaw CPCL →', selectedDevice.address, '\n', cpcl);
      await ZebraPrinter.writeRaw(cpcl);
      setStatus('✅ Printed successfully!');
    } catch (e) {
      setStatus('❌ Print failed: ' + String(e));
      Alert.alert('Print Error', String(e));
    } finally {
      setIsPrinting(false);
    }
  };

  return (
    <ThemedView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent}>

        {/* Device Discovery */}
        <View style={styles.section}>
          <ThemedText style={styles.sectionTitle}>Printer Discovery</ThemedText>
          <View style={styles.buttonRow}>
            <View style={styles.btnFlex}>
              <Button
                title="Paired Devices"
                onPress={loadPairedDevices}
                disabled={isScanning}
                color="#2196F3"
              />
            </View>
            <View style={styles.btnFlex}>
              <Button
                title="Scan Nearby"
                onPress={scanNearby}
                disabled={isScanning}
                color="#673AB7"
              />
            </View>
          </View>

          {isScanning && <ActivityIndicator style={styles.loader} color="#2196F3" />}

          {devices.map(device => (
            <View
              key={device.id}
              style={[styles.deviceItem, selectedDevice?.id === device.id && styles.deviceSelected]}
            >
              <View style={styles.deviceInfo}>
                <ThemedText style={styles.deviceName}>{device.name}</ThemedText>
                <ThemedText style={styles.deviceAddress}>{device.address}</ThemedText>
              </View>
              <Button
                title={selectedDevice?.id === device.id ? '✓ Selected' : 'Select'}
                onPress={() => {
                  setSelectedDevice(device);
                  if (isConnected) {
                    disconnectPrinter();
                  }
                }}
                color={selectedDevice?.id === device.id ? '#4CAF50' : '#2196F3'}
              />
            </View>
          ))}
        </View>

        {/* Connection */}
        <View style={styles.section}>
          <ThemedText style={styles.sectionTitle}>Connection</ThemedText>

          {selectedDevice ? (
            <View style={styles.selectedBadge}>
              <ThemedText style={styles.selectedText}>🖨️ {selectedDevice.name}</ThemedText>
              <ThemedText style={styles.selectedAddr}>{selectedDevice.address}</ThemedText>
            </View>
          ) : (
            <ThemedText style={styles.hint}>Select a printer above first</ThemedText>
          )}

          <View style={[styles.buttonRow, { marginTop: 10 }]}>
            <View style={styles.btnFlex}>
              <Button
                title={isConnecting ? 'Connecting...' : 'Connect'}
                onPress={connectPrinter}
                disabled={!selectedDevice || isConnected || isConnecting}
                color="#2196F3"
              />
            </View>
            <View style={styles.btnFlex}>
              <Button
                title="Disconnect"
                onPress={disconnectPrinter}
                disabled={!isConnected}
                color="#F44336"
              />
            </View>
          </View>

          {isConnecting && <ActivityIndicator style={styles.loader} color="#2196F3" />}

          {isConnected && (
            <ThemedText style={styles.connectedBadge}>● Connected</ThemedText>
          )}
        </View>

        {/* Print */}
        <View style={styles.section}>
          <ThemedText style={styles.sectionTitle}>Print</ThemedText>

          <ThemedText style={styles.label}>Text to Print:</ThemedText>
          <TextInput
            style={styles.input}
            value={customText}
            onChangeText={setCustomText}
            placeholder="Enter text..."
            placeholderTextColor="#999"
            maxLength={50}
          />

          <ThemedText style={styles.label}>CPCL Preview:</ThemedText>
          <View style={styles.cpclBox}>
            <Text style={styles.cpclText}>{generateCPCL(customText)}</Text>
          </View>

          <Button
            title={isPrinting ? 'Printing...' : '🖨️ Print'}
            onPress={printLabel}
            disabled={isPrinting || !isConnected}
            color="#4CAF50"
          />
        </View>

        {/* Status */}
        <View style={[styles.section, styles.statusSection]}>
          <ThemedText style={styles.sectionTitle}>Status</ThemedText>
          <ThemedText style={styles.statusText}>{status}</ThemedText>
        </View>

        {/* Module warning */}
        {!zebraPackageInstalled && (
          <View style={[styles.section, styles.warningSection]}>
            <ThemedText style={styles.warningText}>
              {'⚠️ Package not found\nRun: bun add react-native-zebra-bluetooth-printer'}
            </ThemedText>
          </View>
        )}
        {zebraPackageInstalled && !ZebraPrinter && (
          <View style={[styles.section, styles.warningSection]}>
            <ThemedText style={styles.warningText}>
              {'⚠️ Native module not linked — a native build is required.\nRun: bun android'}
            </ThemedText>
          </View>
        )}
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 32 },
  title: { fontSize: 22, fontWeight: 'bold', marginBottom: 20, textAlign: 'center' },
  section: {
    marginBottom: 20,
    borderRadius: 8,
    padding: 12,
    backgroundColor: 'rgba(0,0,0,0.04)',
  },
  sectionTitle: { fontSize: 16, fontWeight: '600', marginBottom: 10 },
  buttonRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  btnFlex: { flex: 1 },
  loader: { marginVertical: 12 },
  deviceItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 10,
    marginTop: 8,
    backgroundColor: '#fff',
    borderRadius: 6,
    borderLeftWidth: 3,
    borderLeftColor: '#2196F3',
  },
  deviceSelected: {
    borderLeftColor: '#4CAF50',
    backgroundColor: '#f1fff1',
  },
  deviceInfo: { flex: 1 },
  deviceName: { fontSize: 15, fontWeight: '500' },
  deviceAddress: { fontSize: 11, color: '#888', fontFamily: 'monospace', marginTop: 2 },
  connectedBadge: { color: '#4CAF50', fontWeight: '600', marginTop: 8, fontSize: 13 },
  selectedBadge: {
    backgroundColor: '#e8f5e9',
    borderRadius: 6,
    padding: 10,
    marginBottom: 10,
    borderLeftWidth: 3,
    borderLeftColor: '#4CAF50',
  },
  selectedText: { fontWeight: '600', color: '#2e7d32' },
  selectedAddr: { fontSize: 11, color: '#555', fontFamily: 'monospace', marginTop: 2 },
  hint: { color: '#999', fontStyle: 'italic', marginBottom: 10, fontSize: 13 },
  label: { fontSize: 13, fontWeight: '500', marginTop: 10, marginBottom: 4 },
  input: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 4,
    padding: 10,
    marginBottom: 10,
    color: '#fcfcfc',
    fontFamily: 'monospace',
  },
  cpclBox: {
    backgroundColor: '#1e1e1e',
    borderRadius: 6,
    padding: 10,
    marginBottom: 12,
  },
  cpclText: { color: '#00e676', fontFamily: 'monospace', fontSize: 12, lineHeight: 18 },
  statusSection: { backgroundColor: 'rgba(33,150,243,0.07)' },
  statusText: { fontSize: 13, fontStyle: 'italic', color: '#444' },
  warningSection: { backgroundColor: 'rgba(255,152,0,0.1)' },
  warningText: { color: '#e65100', fontSize: 12, lineHeight: 20 },
});
