import { View, Text, StyleSheet } from 'react-native';
import type { DecryptedMessage } from '../store/sessions';

export function MessageBubble({ msg }: { msg: DecryptedMessage }) {
  const isUser = msg.role === 'user';
  const ev = msg.event;

  function renderContent() {
    if (ev.type === 'text') return <Text style={[s.text, isUser && s.textUser]}>{ev.content}</Text>;
    if (ev.type === 'tool-call-start') {
      return (
        <View>
          <Text style={s.toolLabel}>⚙ {ev.tool}</Text>
          <Text style={s.toolInput} numberOfLines={3}>{JSON.stringify(ev.input, null, 2)}</Text>
        </View>
      );
    }
    if (ev.type === 'tool-call-end') return <Text style={s.toolLabel}>✓ {ev.tool} done</Text>;
    if (ev.type === 'file') return <Text style={s.fileLabel}>📄 {ev.path}</Text>;
    if (ev.type === 'permission-request') return <Text style={s.toolLabel}>⚠ Permission: {ev.tool}</Text>;
    // fallback for other event types
    return <Text style={s.text}>{ev.type}</Text>;
  }

  return (
    <View style={[s.bubble, isUser ? s.userBubble : s.agentBubble]}>
      {renderContent()}
    </View>
  );
}

const s = StyleSheet.create({
  bubble: { padding: 10, borderRadius: 14, marginVertical: 3, maxWidth: '85%' },
  userBubble: { alignSelf: 'flex-end', backgroundColor: '#007AFF' },
  agentBubble: { alignSelf: 'flex-start', backgroundColor: '#F2F2F7' },
  text: { fontSize: 15, color: '#1a1a1a' },
  textUser: { color: '#fff' },
  toolLabel: { fontSize: 13, fontWeight: '600', color: '#555', fontFamily: 'Courier' },
  toolInput: { fontSize: 12, color: '#888', fontFamily: 'Courier', marginTop: 2 },
  fileLabel: { fontSize: 13, color: '#007AFF' },
});
