import { View, Text, TextInput, TouchableOpacity, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { useRouter } from 'expo-router';
import { useState, useRef } from 'react';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useSessionStore } from '../src/store/sessions';
import { decryptDataKey } from '../src/crypto/encryption';

function parseQR(data: string): { r: string; s: string; t: string; k: string } | null {
  try {
    const url = new URL(data);
    if (url.protocol !== 'vibemobile:') return null;
    const r = url.searchParams.get('r');
    const s = url.searchParams.get('s');
    const t = url.searchParams.get('t');
    const k = url.searchParams.get('k');
    if (r && s && t && k) return { r, s, t, k };
    return null;
  } catch {
    return null;
  }
}

export default function IndexScreen() {
  const router = useRouter();
  const setSession = useSessionStore((s) => s.setSession);
  const [sessionId, setSessionId] = useState('');
  const [relayUrl, setRelayUrl] = useState('http://localhost:3001');
  const [token, setToken] = useState('');
  const [secretKey, setSecretKey] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [permission, requestPermission] = useCameraPermissions();
  const scannedRef = useRef(false);

  async function connect(r?: string, s?: string, t?: string, k?: string) {
    const url = (r ?? relayUrl).trim();
    const sid = (s ?? sessionId).trim();
    const tok = (t ?? token).trim();
    const sk  = (k ?? secretKey).trim();
    if (!sid || !tok || !sk) {
      setError('All fields are required');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${url}/v1/sessions/${sid}`, {
        headers: { Authorization: `Bearer ${tok}` },
      });
      if (!res.ok) throw new Error(`Session not found (${res.status})`);
      const { encryptedDataKey } = await res.json();
      const skBytes = Buffer.from(sk, 'hex');
      const dataKey = await decryptDataKey(encryptedDataKey, skBytes);
      setSession(sid, dataKey, url, tok);
      router.push(`/session/${sid}`);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Connection failed');
    } finally {
      setLoading(false);
    }
  }

  async function startScan() {
    if (!permission?.granted) {
      const result = await requestPermission();
      if (!result.granted) {
        setError('Camera permission is required to scan QR codes');
        return;
      }
    }
    scannedRef.current = false;
    setScanning(true);
  }

  function handleBarcode({ data }: { data: string }) {
    if (scannedRef.current) return;
    const parsed = parseQR(data);
    if (!parsed) return;
    scannedRef.current = true;
    setScanning(false);
    // Fill fields and auto-connect
    setRelayUrl(parsed.r);
    setSessionId(parsed.s);
    setToken(parsed.t);
    setSecretKey(parsed.k);
    connect(parsed.r, parsed.s, parsed.t, parsed.k);
  }

  if (scanning) {
    return (
      <View style={s.scanContainer}>
        <CameraView
          style={s.camera}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={handleBarcode}
        />
        <View style={s.scanOverlay}>
          <Text style={s.scanText}>Scan the QR code from your terminal</Text>
          <TouchableOpacity style={s.cancelBtn} onPress={() => setScanning(false)}>
            <Text style={s.cancelBtnText}>Cancel</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={s.container}>
      <Text style={s.title}>Vibe Mobile</Text>

      <TouchableOpacity style={s.scanButton} onPress={startScan}>
        <Text style={s.scanButtonText}>Scan QR Code</Text>
      </TouchableOpacity>

      <View style={s.divider}>
        <View style={s.dividerLine} />
        <Text style={s.dividerText}>or enter manually</Text>
        <View style={s.dividerLine} />
      </View>

      <TextInput style={s.input} placeholder="Relay URL" value={relayUrl} onChangeText={setRelayUrl} autoCapitalize="none" keyboardType="url" />
      <TextInput style={s.input} placeholder="Session ID" value={sessionId} onChangeText={setSessionId} autoCapitalize="none" />
      <TextInput style={s.input} placeholder="Auth Token" value={token} onChangeText={setToken} secureTextEntry autoCapitalize="none" />
      <TextInput style={s.input} placeholder="Secret Key (hex)" value={secretKey} onChangeText={setSecretKey} secureTextEntry autoCapitalize="none" />
      {error ? <Text style={s.error}>{error}</Text> : null}
      <TouchableOpacity style={[s.button, loading && s.buttonDisabled]} onPress={() => connect()} disabled={loading}>
        <Text style={s.buttonText}>{loading ? 'Connecting…' : 'Connect'}</Text>
      </TouchableOpacity>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, padding: 24, justifyContent: 'center', backgroundColor: '#fff' },
  title: { fontSize: 28, fontWeight: '800', marginBottom: 32, color: '#1a1a1a', textAlign: 'center' },
  scanButton: { backgroundColor: '#1a1a1a', borderRadius: 12, padding: 18, alignItems: 'center', marginBottom: 24 },
  scanButtonText: { color: '#fff', fontSize: 17, fontWeight: '700' },
  divider: { flexDirection: 'row', alignItems: 'center', marginBottom: 20 },
  dividerLine: { flex: 1, height: 1, backgroundColor: '#e5e5ea' },
  dividerText: { marginHorizontal: 12, fontSize: 13, color: '#999' },
  input: { borderWidth: 1, borderColor: '#ddd', borderRadius: 10, padding: 14, marginBottom: 12, fontSize: 15 },
  error: { color: '#ff3b30', marginBottom: 10, fontSize: 14 },
  button: { backgroundColor: '#007AFF', borderRadius: 10, padding: 16, alignItems: 'center', marginTop: 8 },
  buttonDisabled: { backgroundColor: '#99c4ff' },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  scanContainer: { flex: 1, backgroundColor: '#000' },
  camera: { flex: 1 },
  scanOverlay: { position: 'absolute', bottom: 0, left: 0, right: 0, padding: 32, alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.6)' },
  scanText: { color: '#fff', fontSize: 16, fontWeight: '600', marginBottom: 20, textAlign: 'center' },
  cancelBtn: { backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: 10, paddingVertical: 12, paddingHorizontal: 32 },
  cancelBtnText: { color: '#fff', fontSize: 15, fontWeight: '600' },
});
