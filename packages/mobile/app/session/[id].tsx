import { View, FlatList, TextInput, TouchableOpacity, StyleSheet, Text, KeyboardAvoidingView, Platform } from 'react-native';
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
  const seenIdsRef = useRef(new Set<string>());
  const listRef = useRef<FlatList>(null);
  const fetchingRef = useRef(false);

  useEffect(() => {
    if (!id || !dataKey) return;
    const socket = getSocket(relayUrl, id, userToken);

    const fetchMessages = async () => {
      if (fetchingRef.current) return;
      fetchingRef.current = true;
      try {
        // Always fetch all messages and deduplicate client-side
        const res = await fetch(`${relayUrl}/v1/sessions/${id}/messages`, {
          headers: { Authorization: `Bearer ${userToken}` },
        });
        const { messages: allMsgs } = await res.json();
        for (const m of allMsgs) {
          if (seenIdsRef.current.has(m.id)) continue;
          seenIdsRef.current.add(m.id);
          try {
            const plaintext = await decryptMessage(dataKey, m.content.c);
            const event = JSON.parse(plaintext) as SessionEvent;
            addMessage({ id: m.id, time: m.time, role: m.role, event });
            if (event.type === 'permission-request') setPendingPermission(event);
          } catch {
            // Skip messages that fail to decrypt (e.g. test data)
          }
        }
      } catch (err) {
        console.error('[session] Failed to fetch messages:', err);
      } finally {
        fetchingRef.current = false;
      }
    };

    const handleAgentState = ({ status }: { status: string }) => {
      setAgentStatus(status as 'idle' | 'running' | 'waiting-permission');
    };

    socket.on('update', fetchMessages);
    socket.on('agent-state', handleAgentState);

    // Fetch any messages that arrived before the socket connected
    fetchMessages();

    // Poll every 3s as a fallback in case socket events are missed
    const poll = setInterval(fetchMessages, 3000);

    return () => {
      socket.off('update', fetchMessages);
      socket.off('agent-state', handleAgentState);
      clearInterval(poll);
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
    <KeyboardAvoidingView style={s.container} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} keyboardVerticalOffset={90}>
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
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
      />
      <View style={s.inputRow}>
        <TextInput
          style={s.input}
          value={text}
          onChangeText={setText}
          placeholder="Message…"
          maxLength={4000}
        />
        <TouchableOpacity style={[s.sendBtn, !text.trim() && s.sendBtnDisabled]} onPress={sendMessage} disabled={!text.trim()}>
          <Text style={s.sendBtnText}>↑</Text>
        </TouchableOpacity>
      </View>
      <PermissionPrompt />
    </KeyboardAvoidingView>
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
