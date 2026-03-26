import { View, Text, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';
import { useSessionStore } from '../store/sessions';
import { getSocket } from '../socket/client';

export function PermissionPrompt({ onDemoResponse }: { onDemoResponse?: (approved: boolean) => void } = {}) {
  const { pendingPermission, setPendingPermission, sessionId, dataKey, relayUrl, userToken } = useSessionStore();

  if (!pendingPermission) return null;
  // In demo mode, sessionId/dataKey may not be set — that's ok
  if (!onDemoResponse && (!sessionId || !dataKey)) return null;

  async function respond(approved: boolean) {
    if (onDemoResponse) {
      onDemoResponse(approved);
      return;
    }
    try {
      const socket = getSocket(relayUrl, sessionId!, userToken);
      socket.emit('permission-response', { requestId: pendingPermission!.requestId, approved });
      setPendingPermission(null);
    } catch (err) {
      console.error('[permission] Failed to respond:', err);
      setPendingPermission(null);
    }
  }

  return (
    <View style={s.overlay}>
      <View style={s.card}>
        <View style={s.header}>
          <Text style={s.warningIcon}>{'\u26A0\uFE0F'}</Text>
          <Text style={s.title}>Permission Required</Text>
        </View>
        <View style={s.toolBadge}>
          <Text style={s.toolName}>{pendingPermission.tool}</Text>
        </View>
        <ScrollView style={s.inputScroll}>
          <Text style={s.inputText}>{JSON.stringify(pendingPermission.input, null, 2)}</Text>
        </ScrollView>
        <View style={s.buttons}>
          <TouchableOpacity style={[s.btn, s.denyBtn]} onPress={() => respond(false)} activeOpacity={0.7}>
            <Text style={s.btnText}>Deny</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[s.btn, s.approveBtn]} onPress={() => respond(true)} activeOpacity={0.7}>
            <Text style={s.btnText}>Approve</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  overlay: {
    position: 'absolute',
    bottom: 0, left: 0, right: 0, top: 0,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'flex-end',
  },
  card: {
    backgroundColor: '#262626',
    padding: 20,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingBottom: 34,
    borderTopWidth: 1,
    borderColor: '#3C3C3C',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  warningIcon: { fontSize: 20, marginRight: 8 },
  title: { fontSize: 18, fontWeight: '700', color: '#FFFFFF' },
  toolBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#FA500F20',
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginBottom: 12,
  },
  toolName: { fontSize: 14, fontWeight: '600', color: '#FA500F', fontFamily: 'Courier' },
  inputScroll: {
    maxHeight: 160,
    backgroundColor: '#1E1E1E',
    borderRadius: 10,
    padding: 12,
    marginBottom: 16,
  },
  inputText: { fontSize: 12, fontFamily: 'Courier', color: '#99A1AF' },
  buttons: { flexDirection: 'row', gap: 12 },
  btn: { flex: 1, padding: 14, borderRadius: 12, alignItems: 'center' },
  denyBtn: { backgroundColor: '#E30613' },
  approveBtn: { backgroundColor: '#79CB8E' },
  btnText: { color: '#FFFFFF', fontWeight: '600', fontSize: 15 },
});
