import { View, FlatList, TextInput, TouchableOpacity, StyleSheet, Text, Platform, KeyboardAvoidingView, NativeSyntheticEvent, NativeScrollEvent, AppState } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState, useRef, useCallback } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSessionStore } from '../../src/store/sessions';
import { MessageBubble, ThinkingDots } from '../../src/components/MessageBubble';
import { PermissionPrompt } from '../../src/components/PermissionPrompt';
import { getSocket, onReconnect, disconnectSocket } from '../../src/socket/client';
import { decryptMessage, encryptMessage } from '../../src/crypto/encryption';
import type { SessionEvent } from '@vibe-mobile/wire';
import { nanoid } from 'nanoid/non-secure';
import { useHeaderHeight } from '@react-navigation/elements';

export default function SessionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const {
    messages, addMessage, setAgentStatus, setPendingPermission,
    dataKey, relayUrl, userToken, agentStatus, connectionStatus,
  } = useSessionStore();
  const [text, setText] = useState('');
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [showScrollBtn, setShowScrollBtn] = useState(false);
  const seenIdsRef = useRef(new Set<string>());
  const listRef = useRef<FlatList>(null);
  const fetchingRef = useRef(false);
  const isNearBottomRef = useRef(true);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const insets = useSafeAreaInsets();

  let headerHeight = 0;
  try { headerHeight = useHeaderHeight(); } catch { headerHeight = 96; }

  useEffect(() => {
    if (!id || !dataKey) return;
    const socket = getSocket(relayUrl, id, userToken);

    const fetchMessages = async () => {
      if (fetchingRef.current) return;
      fetchingRef.current = true;
      try {
        const res = await fetch(`${relayUrl}/v1/sessions/${id}/messages`, {
          headers: { Authorization: `Bearer ${userToken}` },
        });
        if (!res.ok) throw new Error(`Server returned ${res.status}`);
        const { messages: allMsgs } = await res.json();
        setFetchError(null);
        for (const m of allMsgs) {
          if (seenIdsRef.current.has(m.id)) continue;
          seenIdsRef.current.add(m.id);
          try {
            const plaintext = await decryptMessage(dataKey, m.content.c);
            const event = JSON.parse(plaintext) as SessionEvent;
            addMessage({ id: m.id, time: m.time, role: m.role, event });
            if (event.type === 'permission-request') setPendingPermission({ requestId: event.requestId, tool: event.tool, input: event.input });
          } catch {
            addMessage({
              id: m.id,
              time: m.time,
              role: m.role,
              event: { type: 'text', content: '[Failed to decrypt]' },
            });
          }
        }
      } catch (err) {
        console.error('[session] Failed to fetch messages:', err);
        setFetchError('Failed to load messages, retrying...');
      } finally {
        fetchingRef.current = false;
      }
    };

    const handleAgentState = ({ status }: { status: string }) => {
      setAgentStatus(status as 'idle' | 'running' | 'waiting-permission');
    };

    socket.on('update', fetchMessages);
    socket.on('agent-state', handleAgentState);

    const unsubReconnect = onReconnect(() => {
      fetchMessages();
    });

    // AppState: pause polling in background, refresh on foreground
    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        // App came to foreground — fetch immediately and resume polling
        fetchMessages();
        if (!pollRef.current) {
          pollRef.current = setInterval(fetchMessages, 3000);
        }
      } else {
        // App went to background — stop polling to save battery
        if (pollRef.current) {
          clearInterval(pollRef.current);
          pollRef.current = null;
        }
      }
    });

    fetchMessages();
    pollRef.current = setInterval(fetchMessages, 3000);

    return () => {
      socket.off('update', fetchMessages);
      socket.off('agent-state', handleAgentState);
      unsubReconnect();
      appStateSub.remove();
      if (pollRef.current) clearInterval(pollRef.current);
      pollRef.current = null;
      disconnectSocket();
    };
  }, [id, dataKey]);

  const isDisconnected = connectionStatus === 'disconnected' || connectionStatus === 'connecting';

  async function sendMessage() {
    if (!text.trim() || !dataKey || !id) return;
    setSendError(null);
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
      setSendError('Failed to send. Tap to retry.');
    }
  }

  const handleScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    const distanceFromBottom = contentSize.height - layoutMeasurement.height - contentOffset.y;
    const nearBottom = distanceFromBottom < 100;
    isNearBottomRef.current = nearBottom;
    setShowScrollBtn(!nearBottom);
  }, []);

  const scrollToBottom = useCallback(() => {
    listRef.current?.scrollToEnd({ animated: true });
  }, []);

  // Auto-scroll only when user is near bottom
  const handleContentSizeChange = useCallback(() => {
    if (isNearBottomRef.current) {
      listRef.current?.scrollToEnd({ animated: true });
    }
  }, []);

  const sendDisabled = !text.trim() || isDisconnected;
  const showThinking = agentStatus === 'running';

  const statusColor = connectionStatus === 'connected' ? '#30D158'
    : connectionStatus === 'connecting' ? '#FA500F' : '#E30613';

  const renderEmptyState = useCallback(() => (
    <View style={s.emptyState}>
      <Text style={s.emptyIcon}>{'\u2728'}</Text>
      <Text style={s.emptyTitle}>Session Connected</Text>
      <Text style={s.emptySubtitle}>Send a message to start working with{'\n'}your desktop Vibe CLI agent</Text>
    </View>
  ), []);

  return (
    <KeyboardAvoidingView
      style={s.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={headerHeight}
    >
      {/* Status bar */}
      <View style={s.statusBar}>
        <View style={s.statusLeft}>
          <View style={[s.statusDot, { backgroundColor: statusColor }]} />
          <Text style={s.statusLabel}>
            {connectionStatus === 'connected' ? 'Connected' : connectionStatus === 'connecting' ? 'Reconnecting\u2026' : 'Disconnected'}
          </Text>
        </View>
        {agentStatus !== 'idle' && (
          <View style={s.agentBadge}>
            <Text style={s.agentBadgeText}>
              {agentStatus === 'running' ? 'Thinking' : 'Awaiting'}
            </Text>
          </View>
        )}
      </View>

      {/* Connection lost banner */}
      {connectionStatus !== 'connected' && (
        <View style={s.banner}>
          <Text style={s.bannerText}>
            {connectionStatus === 'connecting' ? 'Reconnecting to session\u2026' : 'Connection lost. Will retry automatically.'}
          </Text>
        </View>
      )}

      {/* Fetch error banner */}
      {fetchError && (
        <View style={[s.banner, s.bannerError]}>
          <Text style={[s.bannerText, s.bannerErrorText]}>{fetchError}</Text>
        </View>
      )}

      {/* Messages */}
      <View style={s.listContainer}>
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(m) => m.id}
          renderItem={({ item }) => <MessageBubble msg={item} />}
          ListFooterComponent={showThinking ? <ThinkingDots /> : null}
          ListEmptyComponent={renderEmptyState}
          onContentSizeChange={handleContentSizeChange}
          onScroll={handleScroll}
          scrollEventThrottle={100}
          contentContainerStyle={[s.list, messages.length === 0 && s.listEmpty]}
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
        />

        {/* Scroll to bottom button */}
        {showScrollBtn && (
          <TouchableOpacity style={s.scrollBtn} onPress={scrollToBottom} activeOpacity={0.8}>
            <Text style={s.scrollBtnText}>{'\u2193'}</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Send error */}
      {sendError && (
        <View style={s.sendErrorRow}>
          <Text style={s.sendErrorText}>{sendError}</Text>
        </View>
      )}

      {/* Input */}
      <View style={[s.inputBar, { paddingBottom: Math.max(insets.bottom, 8) }]}>
        <TextInput
          style={[s.input, isDisconnected && s.inputDisabled]}
          value={text}
          onChangeText={(t) => { setText(t); setSendError(null); }}
          placeholder={isDisconnected ? 'Waiting for connection\u2026' : 'Message\u2026'}
          placeholderTextColor="#6A7282"
          maxLength={4000}
          editable={!isDisconnected}
          onSubmitEditing={sendMessage}
          returnKeyType="send"
        />
        <TouchableOpacity
          style={[s.sendBtn, sendDisabled && s.sendBtnDisabled]}
          onPress={sendMessage}
          disabled={sendDisabled}
          activeOpacity={0.7}
        >
          <Text style={s.sendIcon}>{'\u2191'}</Text>
        </TouchableOpacity>
      </View>
      <PermissionPrompt />
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#1E1E1E' },

  // Status bar
  statusBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: '#262626',
    borderBottomWidth: 1,
    borderBottomColor: '#3C3C3C',
  },
  statusLeft: { flexDirection: 'row', alignItems: 'center' },
  statusDot: { width: 8, height: 8, borderRadius: 4, marginRight: 8 },
  statusLabel: { fontSize: 13, color: '#99A1AF', fontWeight: '500' },
  agentBadge: {
    backgroundColor: '#FA500F20',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  agentBadgeText: { fontSize: 11, color: '#FA500F', fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5 },

  // Banners
  banner: {
    paddingVertical: 6,
    paddingHorizontal: 16,
    backgroundColor: '#FA500F18',
    borderBottomWidth: 1,
    borderBottomColor: '#FA500F30',
    alignItems: 'center',
  },
  bannerText: { color: '#FA500F', fontSize: 12, fontWeight: '500' },
  bannerError: {
    backgroundColor: '#E3061318',
    borderBottomColor: '#E3061330',
  },
  bannerErrorText: { color: '#E30613' },

  // Message list
  listContainer: { flex: 1 },
  list: { padding: 12, paddingBottom: 8 },
  listEmpty: { flex: 1 },

  // Empty state
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 40,
  },
  emptyIcon: { fontSize: 40, marginBottom: 16 },
  emptyTitle: { fontSize: 20, fontWeight: '700', color: '#FFFFFF', marginBottom: 8 },
  emptySubtitle: { fontSize: 14, color: '#6A7282', textAlign: 'center', lineHeight: 20 },

  // Scroll to bottom
  scrollBtn: {
    position: 'absolute',
    bottom: 12,
    right: 16,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#262626',
    borderWidth: 1,
    borderColor: '#3C3C3C',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 4,
  },
  scrollBtnText: { color: '#FA500F', fontSize: 18, fontWeight: '700' },

  // Send error
  sendErrorRow: { paddingHorizontal: 16, paddingBottom: 4 },
  sendErrorText: { color: '#E30613', fontSize: 12 },

  // Input bar
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 10,
    paddingTop: 8,
    backgroundColor: '#262626',
    borderTopWidth: 1,
    borderTopColor: '#3C3C3C',
  },
  input: {
    flex: 1,
    backgroundColor: '#1E1E1E',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginRight: 8,
    fontSize: 15,
    color: '#FFFFFF',
    maxHeight: 120,
    borderWidth: 1,
    borderColor: '#3C3C3C',
  },
  inputDisabled: { opacity: 0.5 },
  sendBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#FA500F',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  sendBtnDisabled: { backgroundColor: '#FA500F40' },
  sendIcon: { color: '#FFFFFF', fontSize: 18, fontWeight: '700' },
});
