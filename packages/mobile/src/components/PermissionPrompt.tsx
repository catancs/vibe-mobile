import { View, Text, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';
import { useSessionStore } from '../store/sessions';
import { getSocket } from '../socket/client';

export function PermissionPrompt() {
  const { pendingPermission, setPendingPermission, sessionId, dataKey, relayUrl, userToken } = useSessionStore();

  if (!pendingPermission || !sessionId || !dataKey) return null;

  async function respond(approved: boolean) {
    try {
      const socket = getSocket(relayUrl, sessionId!, userToken);
      socket.emit('permission-response', { requestId: pendingPermission!.requestId, approved });
      setPendingPermission(null);
    } catch (err) {
      console.error('[permission] Failed to respond:', err);
      // Still clear the prompt so the user isn't stuck
      setPendingPermission(null);
    }
  }

  return (
    <View style={s.overlay}>
      <View style={s.card}>
        <Text style={s.title}>Permission Required</Text>
        <Text style={s.toolName}>{pendingPermission.tool}</Text>
        <ScrollView style={s.inputScroll}>
          <Text style={s.inputText}>{JSON.stringify(pendingPermission.input, null, 2)}</Text>
        </ScrollView>
        <View style={s.buttons}>
          <TouchableOpacity style={[s.btn, s.denyBtn]} onPress={() => respond(false)}>
            <Text style={s.btnText}>Deny</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[s.btn, s.approveBtn]} onPress={() => respond(true)}>
            <Text style={s.btnText}>Approve</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  overlay: { position: 'absolute', bottom: 0, left: 0, right: 0, top: 0, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  card: { backgroundColor: '#fff', padding: 20, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingBottom: 34 },
  title: { fontSize: 18, fontWeight: '700', marginBottom: 6, color: '#1a1a1a' },
  toolName: { fontSize: 15, fontWeight: '600', color: '#007AFF', marginBottom: 10 },
  inputScroll: { maxHeight: 160, backgroundColor: '#F2F2F7', borderRadius: 8, padding: 10, marginBottom: 16 },
  inputText: { fontSize: 12, fontFamily: 'Courier', color: '#333' },
  buttons: { flexDirection: 'row', gap: 12 },
  btn: { flex: 1, padding: 14, borderRadius: 10, alignItems: 'center' },
  denyBtn: { backgroundColor: '#ff3b30' },
  approveBtn: { backgroundColor: '#34c759' },
  btnText: { color: '#fff', fontWeight: '600', fontSize: 15 },
});
