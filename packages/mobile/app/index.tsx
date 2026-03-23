import { View, Text, TextInput, TouchableOpacity, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useSessionStore } from '../src/store/sessions';
import { decryptDataKey } from '../src/crypto/encryption';

export default function IndexScreen() {
  const router = useRouter();
  const setSession = useSessionStore((s) => s.setSession);
  const [sessionId, setSessionId] = useState('');
  const [relayUrl, setRelayUrl] = useState('http://localhost:3001');
  const [token, setToken] = useState('');
  const [secretKey, setSecretKey] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function connect() {
    if (!sessionId.trim() || !token.trim() || !secretKey.trim()) {
      setError('All fields are required');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${relayUrl}/v1/sessions/${sessionId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error(`Session not found (${res.status})`);
      const { encryptedDataKey } = await res.json();
      const skBytes = Buffer.from(secretKey.trim(), 'hex');
      const dataKey = await decryptDataKey(encryptedDataKey, skBytes);
      setSession(sessionId.trim(), dataKey, relayUrl.trim(), token.trim());
      router.push(`/session/${sessionId.trim()}`);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Connection failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={s.container}>
      <Text style={s.title}>Connect to Session</Text>
      <TextInput style={s.input} placeholder="Relay URL" value={relayUrl} onChangeText={setRelayUrl} autoCapitalize="none" keyboardType="url" />
      <TextInput style={s.input} placeholder="Session ID" value={sessionId} onChangeText={setSessionId} autoCapitalize="none" />
      <TextInput style={s.input} placeholder="Auth Token" value={token} onChangeText={setToken} secureTextEntry autoCapitalize="none" />
      <TextInput style={s.input} placeholder="Secret Key (hex)" value={secretKey} onChangeText={setSecretKey} secureTextEntry autoCapitalize="none" />
      {error ? <Text style={s.error}>{error}</Text> : null}
      <TouchableOpacity style={[s.button, loading && s.buttonDisabled]} onPress={connect} disabled={loading}>
        <Text style={s.buttonText}>{loading ? 'Connecting…' : 'Connect'}</Text>
      </TouchableOpacity>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, padding: 24, justifyContent: 'center', backgroundColor: '#fff' },
  title: { fontSize: 26, fontWeight: '700', marginBottom: 28, color: '#1a1a1a' },
  input: { borderWidth: 1, borderColor: '#ddd', borderRadius: 10, padding: 14, marginBottom: 12, fontSize: 15 },
  error: { color: '#ff3b30', marginBottom: 10, fontSize: 14 },
  button: { backgroundColor: '#007AFF', borderRadius: 10, padding: 16, alignItems: 'center', marginTop: 8 },
  buttonDisabled: { backgroundColor: '#99c4ff' },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
});
