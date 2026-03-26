import { View, Text, TextInput, TouchableOpacity, StyleSheet, KeyboardAvoidingView, Platform, FlatList, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { useState, useRef, useCallback } from 'react';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useSessionStore, SavedSession } from '../src/store/sessions';
import { decryptDataKey } from '../src/crypto/encryption';

function parseQR(data: string): { r: string; s: string; t: string; k: string } | null {
  try {
    const parsed = JSON.parse(data);
    if (parsed.r && parsed.s && parsed.t && parsed.k) return parsed;
    return null;
  } catch {
    return null;
  }
}

function truncateId(id: string): string {
  if (id.length <= 12) return id;
  return `${id.slice(0, 6)}\u2026${id.slice(-4)}`;
}

export default function IndexScreen() {
  const router = useRouter();
  const setSession = useSessionStore((s) => s.setSession);
  const savedSessions = useSessionStore((s) => s.savedSessions);
  const deleteSession = useSessionStore((s) => s.deleteSession);
  const [sessionId, setSessionId] = useState('');
  const [relayUrl, setRelayUrl] = useState('https://vibe-mobile-relay.fly.dev');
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
      let res: Response;
      try {
        res = await fetch(`${url}/v1/sessions/${sid}`, {
          headers: { Authorization: `Bearer ${tok}` },
        });
      } catch (networkErr) {
        setError('Cannot reach relay server');
        return;
      }

      if (res.status === 404) { setError('Session not found or expired'); return; }
      if (res.status === 401) { setError('Invalid auth token'); return; }
      if (!res.ok) { setError(`Connection failed (${res.status})`); return; }

      const { encryptedDataKey } = await res.json();
      let dataKey: Uint8Array;
      try {
        const skBytes = Buffer.from(sk, 'hex');
        dataKey = await decryptDataKey(encryptedDataKey, skBytes);
      } catch {
        setError('Invalid secret key');
        return;
      }
      setSession(sid, dataKey, url, tok, sk);
      router.push(`/session/${sid}`);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Connection failed');
    } finally {
      setLoading(false);
    }
  }

  async function reconnectSaved(saved: SavedSession) {
    setLoading(true);
    setError('');
    try {
      let res: Response;
      try {
        res = await fetch(`${saved.relayUrl}/v1/sessions/${saved.id}`, {
          headers: { Authorization: `Bearer ${saved.userToken}` },
        });
      } catch {
        setError('Cannot reach relay server');
        return;
      }

      if (res.status === 404) { setError('Session not found or expired'); return; }
      if (res.status === 401) { setError('Invalid auth token'); return; }
      if (!res.ok) { setError(`Connection failed (${res.status})`); return; }

      const { encryptedDataKey } = await res.json();
      let dataKey: Uint8Array;
      try {
        const skBytes = Buffer.from(saved.secretKeyHex, 'hex');
        dataKey = await decryptDataKey(encryptedDataKey, skBytes);
      } catch {
        setError('Invalid secret key');
        return;
      }
      setSession(saved.id, dataKey, saved.relayUrl, saved.userToken, saved.secretKeyHex);
      router.push(`/session/${saved.id}`);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Connection failed');
    } finally {
      setLoading(false);
    }
  }

  function confirmDelete(saved: SavedSession) {
    Alert.alert(
      'Delete Session',
      `Remove saved session ${truncateId(saved.id)}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => deleteSession(saved.id) },
      ],
    );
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
    console.log('[scan] Barcode detected:', data.substring(0, 50));
    if (scannedRef.current) return;
    const parsed = parseQR(data);
    if (!parsed) {
      console.log('[scan] Failed to parse QR data');
      return;
    }
    scannedRef.current = true;
    setScanning(false);
    setRelayUrl(parsed.r);
    setSessionId(parsed.s);
    setToken(parsed.t);
    setSecretKey(parsed.k);
    connect(parsed.r, parsed.s, parsed.t, parsed.k);
  }

  const renderSavedSession = useCallback(({ item }: { item: SavedSession }) => (
    <TouchableOpacity
      style={s.savedItem}
      onPress={() => reconnectSaved(item)}
      onLongPress={() => confirmDelete(item)}
      activeOpacity={0.7}
    >
      <View style={s.savedInfo}>
        <Text style={s.savedId}>{truncateId(item.id)}</Text>
        <Text style={s.savedUrl}>{item.relayUrl}</Text>
      </View>
      <TouchableOpacity style={s.deleteBtn} onPress={() => confirmDelete(item)}>
        <Text style={s.deleteBtnText}>{'\u00D7'}</Text>
      </TouchableOpacity>
    </TouchableOpacity>
  ), []);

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
          <TouchableOpacity style={s.cancelBtn} onPress={() => setScanning(false)} activeOpacity={0.7}>
            <Text style={s.cancelBtnText}>Cancel</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={s.container}>
      <Text style={s.title}>Vibe Mobile</Text>
      <Text style={s.subtitle}>Control your desktop CLI from anywhere</Text>

      {savedSessions.length > 0 && (
        <View style={s.savedSection}>
          <Text style={s.sectionHeader}>Recent Sessions</Text>
          <FlatList
            data={savedSessions}
            keyExtractor={(item) => item.id}
            renderItem={renderSavedSession}
            style={s.savedList}
            scrollEnabled={savedSessions.length > 3}
          />
        </View>
      )}

      <TouchableOpacity style={s.scanButton} onPress={startScan} activeOpacity={0.7}>
        <Text style={s.scanButtonText}>Scan QR Code</Text>
      </TouchableOpacity>

      <TouchableOpacity style={s.demoButton} onPress={() => router.push('/session/demo')} activeOpacity={0.7}>
        <Text style={s.demoButtonText}>Try Demo</Text>
      </TouchableOpacity>

      <View style={s.divider}>
        <View style={s.dividerLine} />
        <Text style={s.dividerText}>or enter manually</Text>
        <View style={s.dividerLine} />
      </View>

      <TextInput style={s.input} placeholder="Relay URL" value={relayUrl} onChangeText={setRelayUrl} autoCapitalize="none" keyboardType="url" placeholderTextColor="#636366" />
      <TextInput style={s.input} placeholder="Session ID" value={sessionId} onChangeText={setSessionId} autoCapitalize="none" placeholderTextColor="#636366" />
      <TextInput style={s.input} placeholder="Auth Token" value={token} onChangeText={setToken} secureTextEntry autoCapitalize="none" placeholderTextColor="#636366" />
      <TextInput style={s.input} placeholder="Secret Key (hex)" value={secretKey} onChangeText={setSecretKey} secureTextEntry autoCapitalize="none" placeholderTextColor="#636366" />
      {error ? <Text style={s.error}>{error}</Text> : null}
      <TouchableOpacity style={[s.button, loading && s.buttonDisabled]} onPress={() => connect()} disabled={loading} activeOpacity={0.7}>
        <Text style={s.buttonText}>{loading ? 'Connecting\u2026' : 'Connect'}</Text>
      </TouchableOpacity>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, padding: 24, justifyContent: 'center', backgroundColor: '#1E1E1E' },
  title: { fontSize: 32, fontWeight: '800', color: '#FFFFFF', textAlign: 'center', letterSpacing: -0.5 },
  subtitle: { fontSize: 14, color: '#6A7282', textAlign: 'center', marginBottom: 28, marginTop: 4 },

  // Saved sessions
  savedSection: { marginBottom: 20 },
  sectionHeader: { fontSize: 12, fontWeight: '600', color: '#6A7282', marginBottom: 8, textTransform: 'uppercase', letterSpacing: 1 },
  savedList: { maxHeight: 180 },
  savedItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#262626',
    borderRadius: 12,
    padding: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#3C3C3C',
  },
  savedInfo: { flex: 1 },
  savedId: { fontSize: 14, fontWeight: '600', color: '#FFFFFF', fontFamily: 'Courier' },
  savedUrl: { fontSize: 11, color: '#6A7282', marginTop: 2 },
  deleteBtn: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#3C3C3C', alignItems: 'center', justifyContent: 'center' },
  deleteBtnText: { fontSize: 18, color: '#99A1AF', fontWeight: '600' },

  // Scan button — Mistral orange
  scanButton: { backgroundColor: '#FA500F', borderRadius: 14, padding: 18, alignItems: 'center', marginBottom: 10 },
  scanButtonText: { color: '#FFFFFF', fontSize: 17, fontWeight: '700' },

  // Demo button
  demoButton: { backgroundColor: '#262626', borderRadius: 14, padding: 14, alignItems: 'center', marginBottom: 24, borderWidth: 1, borderColor: '#3C3C3C' },
  demoButtonText: { color: '#FF8205', fontSize: 15, fontWeight: '600' },

  // Divider
  divider: { flexDirection: 'row', alignItems: 'center', marginBottom: 20 },
  dividerLine: { flex: 1, height: 1, backgroundColor: '#3C3C3C' },
  dividerText: { marginHorizontal: 12, fontSize: 12, color: '#6A7282' },

  // Inputs
  input: {
    backgroundColor: '#262626',
    borderWidth: 1,
    borderColor: '#3C3C3C',
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    fontSize: 15,
    color: '#FFFFFF',
  },
  error: { color: '#E30613', marginBottom: 10, fontSize: 13 },
  button: { backgroundColor: '#FF8205', borderRadius: 12, padding: 16, alignItems: 'center', marginTop: 8 },
  buttonDisabled: { backgroundColor: '#FF820540' },
  buttonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },

  // Scanner
  scanContainer: { flex: 1, backgroundColor: '#000' },
  camera: { flex: 1 },
  scanOverlay: { position: 'absolute', bottom: 0, left: 0, right: 0, padding: 32, alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.7)' },
  scanText: { color: '#FFFFFF', fontSize: 16, fontWeight: '600', marginBottom: 20, textAlign: 'center' },
  cancelBtn: { backgroundColor: '#3C3C3C', borderRadius: 12, paddingVertical: 12, paddingHorizontal: 32 },
  cancelBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
});
