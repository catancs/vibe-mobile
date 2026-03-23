import { View, FlatList, TextInput, TouchableOpacity, StyleSheet, Text, ActivityIndicator } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState, useRef } from 'react';
import { useSessionStore } from '../../src/store/sessions';
import { MessageBubble } from '../../src/components/MessageBubble';
import { PermissionPrompt } from '../../src/components/PermissionPrompt';
import { getSocket } from '../../src/socket/client';
import { decryptMessage, encryptMessage } from '../../src/crypto/encryption';
import type { SessionEvent } from '@vibe-mobile/wire';
import { nanoid } from 'nanoid/non-secure';

export default function SessionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { messages, addMessage, setAgentStatus, setPendingPermission, dataKey, relayUrl, userToken, agentStatus } = useSessionStore();
  const [text, setText] = useState('');
  const lastSeqRef = useRef(-1);
  const listRef = useRef<FlatList>(null);

  useEffect(() => {
    if (!id || !dataKey) return;
    const socket = getSocket(relayUrl, id, userToken);

    const handleUpdate = async ({ seq }: { sessionId: string; seq: number }) => {
      try {
        const res = await fetch(`${relayUrl}/v1/sessions/${id}/messages?after_seq=${lastSeqRef.current}`, {
          headers: { Authorization: `Bearer ${userToken}` },
        });
        const { messages: newMsgs } = await res.json();
        for (const m of newMsgs) {
          const plaintext = await decryptMessage(dataKey, m.content.c);
          const event = JSON.parse(plaintext) as SessionEvent;
          addMessage({ id: m.id, time: m.time, role: m.role, event });
          if (event.type === 'permission-request') setPendingPermission(event);
          lastSeqRef.current = m.seq;
        }
      } catch (err) {
        console.error('[session] Failed to fetch messages:', err);
      }
    };

    const handleAgentState = ({ status }: { status: string }) => {
      setAgentStatus(status as 'idle' | 'running' | 'waiting-permission');
    };

    socket.on('update', handleUpdate);
    socket.on('agent-state', handleAgentState);

    return () => {
      socket.off('update', handleUpdate);
      socket.off('agent-state', handleAgentState);
    };
  }, [id, dataKey]);

  async function sendMessage() {
    if (!text.trim() || !dataKey || !id) return;
    try {
      const encrypted = await encryptMessage(dataKey, JSON.stringify({ text: text.trim() }));
      const socket = getSocket(relayUrl, id, userToken);
      socket.emit('user-message', { sessionId: id, content: { t: 'encrypted', c: encrypted } });
      addMessage({
        id: nanoid(),
        time: Date.now(),
        role: 'user',
        event: { type: 'text', content: text.trim() },
      });
      setText('');
    } catch (err) {
      console.error('[session] Failed to send message:', err);
    }
  }

  return (
    <View style={s.container}>
      <View style={s.statusBar}>
        <Text style={s.statusText}>
          {agentStatus === 'idle' ? '● Idle' : agentStatus === 'running' ? '● Running' : '● Waiting'}
        </Text>
      </View>
      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={(m) => m.id}
        renderItem={({ item }) => <MessageBubble msg={item} />}
        onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
        contentContainerStyle={s.list}
      />
      <View style={s.inputRow}>
        <TextInput
          style={s.input}
          value={text}
          onChangeText={setText}
          placeholder="Message…"
          multiline
          maxLength={4000}
          returnKeyType="send"
          onSubmitEditing={sendMessage}
        />
        <TouchableOpacity style={[s.sendBtn, !text.trim() && s.sendBtnDisabled]} onPress={sendMessage} disabled={!text.trim()}>
          <Text style={s.sendBtnText}>↑</Text>
        </TouchableOpacity>
      </View>
      <PermissionPrompt />
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  statusBar: { paddingHorizontal: 16, paddingVertical: 6, backgroundColor: '#F2F2F7', borderBottomWidth: 1, borderColor: '#e5e5ea' },
  statusText: { fontSize: 12, color: '#666' },
  list: { padding: 12, paddingBottom: 8 },
  inputRow: { flexDirection: 'row', padding: 8, borderTopWidth: 1, borderColor: '#e5e5ea', alignItems: 'flex-end', backgroundColor: '#fff' },
  input: { flex: 1, borderWidth: 1, borderColor: '#ddd', borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8, marginRight: 8, maxHeight: 120, fontSize: 15 },
  sendBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#007AFF', alignItems: 'center', justifyContent: 'center' },
  sendBtnDisabled: { backgroundColor: '#c7d8f0' },
  sendBtnText: { color: '#fff', fontSize: 18, fontWeight: '700' },
});
