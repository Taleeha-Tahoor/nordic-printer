/**
 * Example: Using the Zebra Printer in Your App
 * Copy and adapt these patterns for your own usage
 */

import React, { useState } from 'react';
import { View, Button, Text, TextInput, StyleSheet, Alert } from 'react-native';
import { 
  generatePrintJob, 
  generateText, 
  generateBarcode, 
  generateBox,
  Templates,
  PrinterDeviceManager,
  inchesToDots,
  mmToDots 
} from '../lib/printer-utils';

// Example 1: Simple Print Component
export function SimplePrintExample() {
  const [text, setText] = useState('Hello World');
  const printerManager = new PrinterDeviceManager();

  const handlePrint = async () => {
    try {
      // Generate CPCL command
      const command = generatePrintJob(
        generateText(50, 50, text)
      );

      // Send to printer (requires device to be connected first)
      await printerManager.sendCommand(command);
      Alert.alert('Success', 'Print command sent!');
    } catch (error) {
      Alert.alert('Error', String(error));
    }
  };

  return (
    <View style={styles.container}>
      <TextInput
        style={styles.input}
        placeholder="Enter text to print"
        value={text}
        onChangeText={setText}
      />
      <Button title="Print" onPress={handlePrint} />
    </View>
  );
}

// Example 2: Using Template
export function TemplateExample() {
  const printerManager = new PrinterDeviceManager();

  const handlePrintShippingLabel = async () => {
    try {
      const command = Templates.shippingLabel(
        'ORD-20240327-001',
        'John Smith',
        '123 Main Street, Boston, MA 02101'
      );
      
      await printerManager.sendCommand(command);
      Alert.alert('Success', 'Shipping label printed!');
    } catch (error) {
      Alert.alert('Error', String(error));
    }
  };

  return (
    <View style={styles.container}>
      <Button title="Print Shipping Label" onPress={handlePrintShippingLabel} />
      <Button title="Print Product Label" onPress={() => {
        const cmd = Templates.productLabel('T-Shirt Blue XL', 'SKU-12345', '$29.99');
        // Send command...
      }} />
      <Button title="Print Inventory Tag" onPress={() => {
        const cmd = Templates.inventoryTag('INV-54321', 'Shelf-A1', '100');
        // Send command...
      }} />
    </View>
  );
}

// Example 3: Custom Label with Multiple Elements
export function CustomLabelExample() {
  const printerManager = new PrinterDeviceManager();

  const handlePrintCustom = async () => {
    try {
      // Build custom label with multiple elements
      const command = generatePrintJob(
        // Draw border box
        generateBox(10, 10, 790, 280),
        
        // Title
        generateText(20, 20, 'PACKING SLIP', 0, 1), // Bold
        
        // Order details
        generateText(20, 60, 'Order: ORD-123456'),
        generateText(20, 100, 'Customer: Jane Doe'),
        generateText(20, 140, 'Items: 3'),
        
        // Barcode
        generateBarcode(20, 180, '128', 50, 'ORD-123456')
      );

      await printerManager.sendCommand(command);
      Alert.alert('Success', 'Custom label printed!');
    } catch (error) {
      Alert.alert('Error', String(error));
    }
  };

  return (
    <View style={styles.container}>
      <Button title="Print Custom Label" onPress={handlePrintCustom} />
    </View>
  );
}

// Example 4: Using Coordinate Helpers
export function CoordinateExample() {
  const printerManager = new PrinterDeviceManager();

  const handlePrint = async () => {
    try {
      // Convert measurements to dots
      const topMargin = inchesToDots(0.5);        // 0.5 inches
      const leftMargin = mmToDots(10);            // 10mm
      const labelWidth = inchesToDots(4);         // 4 inches
      const labelHeight = inchesToDots(6);        // 6 inches

      const command = generatePrintJob(
        // Border using calculated dimensions
        generateBox(
          leftMargin,
          topMargin,
          labelWidth - leftMargin * 2,
          labelHeight - topMargin * 2
        ),
        
        // Text positioned with helpers
        generateText(leftMargin + 10, topMargin + 10, 'Dimensions Example')
      );

      await printerManager.sendCommand(command);
      Alert.alert('Success', 'Printed with calculated coordinates!');
    } catch (error) {
      Alert.alert('Error', String(error));
    }
  };

  return (
    <View style={styles.container}>
      <Button title="Print with Helpers" onPress={handlePrint} />
    </View>
  );
}

// Example 5: Practical Workflow
export function PracticalWorkflowExample() {
  const [orderNumber, setOrderNumber] = useState('');
  const [customerName, setCustomerName] = useState('');
  const printerManager = new PrinterDeviceManager();

  const handlePrintOrder = async () => {
    if (!orderNumber || !customerName) {
      Alert.alert('Error', 'Please fill in all fields');
      return;
    }

    try {
      const command = generatePrintJob(
        // Header
        generateText(30, 20, 'SHIPPING LABEL'),
        
        // Order info
        generateText(30, 60, `Order #${orderNumber}`),
        generateText(30, 100, `Ship to: ${customerName}`),
        
        // Barcode with order number
        generateBarcode(30, 150, '128', 40, orderNumber),
        
        // Date
        generateText(30, 210, `Date: ${new Date().toLocaleDateString()}`)
      );

      // In real scenario, device would already be connected
      // await printerManager.sendCommand(command);
      
      Alert.alert('Success', `Order ${orderNumber} printed!`);
      setOrderNumber('');
      setCustomerName('');
    } catch (error) {
      Alert.alert('Error', String(error));
    }
  };

  return (
    <View style={styles.container}>
      <TextInput
        style={styles.input}
        placeholder="Order Number"
        value={orderNumber}
        onChangeText={setOrderNumber}
      />
      <TextInput
        style={styles.input}
        placeholder="Customer Name"
        value={customerName}
        onChangeText={setCustomerName}
      />
      <Button title="Print Order" onPress={handlePrintOrder} />
    </View>
  );
}

// Example 6: Device Manager Usage
export class PrinterDemo {
  private manager = new PrinterDeviceManager();

  async connectAndPrint(address: string, text: string, BluetoothModule: any) {
    try {
      // Connect to device
      await this.manager.connectBluetoothDevice(address, BluetoothModule);
      console.log('Connected!');

      // Generate command
      const command = generatePrintJob(
        generateText(50, 50, text)
      );

      // Send print command
      await this.manager.sendCommand(command);
      console.log('Print sent!');

      // Disconnect
      await this.manager.disconnect();
      console.log('Disconnected');
    } catch (error) {
      console.error('Error:', error);
    }
  }

  // Check connection status
  handleStatusCheck() {
    if (this.manager.isConnected()) {
      console.log(`Connected via ${this.manager.getConnectionType()}`);
    } else {
      console.log('Not connected');
    }
  }
}

// Styles
const styles = StyleSheet.create({
  container: {
    padding: 16,
    gap: 12,
  },
  input: {
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 4,
    padding: 10,
  },
});

/**
 * Usage Pattern:
 * 
 * 1. In your component:
 *    import { generatePrintJob, generateText } from '@/lib/printer-utils';
 * 
 * 2. Create command:
 *    const cmd = generatePrintJob(generateText(50, 50, 'Text'));
 * 
 * 3. Send to printer:
 *    await device.write(cmd);  // Bluetooth
 *    // or
 *    await UsbManager.bulkTransfer(device, endpoint, cmd);  // USB
 * 
 * 4. Test without device:
 *    console.log(cmd);  // View CPCL syntax
 * 
 */
