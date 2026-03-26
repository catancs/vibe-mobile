import { View, FlatList, TextInput, TouchableOpacity, StyleSheet, Text, Platform, KeyboardAvoidingView, NativeSyntheticEvent, NativeScrollEvent } from 'react-native';
import { useEffect, useState, useRef, useCallback } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MessageBubble, ThinkingDots } from '../../src/components/MessageBubble';
import { PermissionPrompt } from '../../src/components/PermissionPrompt';
import { useSessionStore, DecryptedMessage } from '../../src/store/sessions';
import { createDemoSession, DemoController } from '../../src/demo/mockSession';
import { useHeaderHeight } from '@react-navigation/elements';

export default function DemoSessionScreen() {
  const {
    messages, addMessage, setAgentStatus, setPendingPermission,
    agentStatus, pendingPermission,
  } = useSessionStore();
  const [text, setText] = useState('');
  const [showScrollBtn, setShowScrollBtn] = useState(false);
  const listRef = useRef<FlatList>(null);
  const isNearBottomRef = useRef(true);
  const demoRef = useRef<DemoController | null>(null);
  const insets = useSafeAreaInsets();

  let headerHeight = 0;
  try { headerHeight = useHeaderHeight(); } catch { headerHeight = 96; }

  useEffect(() => {
    // Reset messages for demo
    useSessionStore.setState({ messages: [], agentStatus: 'idle', pendingPermission: null });

    const demo = createDemoSession(addMessage, setAgentStatus, setPendingPermission);
    demoRef.current = demo;
    demo.start();

    return () => {
      demo.stop();
      useSessionStore.setState({ messages: [], agentStatus: 'idle', pendingPermission: null });
    };
  }, []);

  // Wire up permission responses to demo controller
  const originalSetPendingPermission = setPendingPermission;

  function sendMessage() {
    if (!text.trim()) return;
    demoRef.current?.onUserMessage(text.trim());
    setText('');
  }

  function handlePermission(approved: boolean) {
    demoRef.current?.onPermissionResponse(approved);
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

  const handleContentSizeChange = useCallback(() => {
    if (isNearBottomRef.current) {
      listRef.current?.scrollToEnd({ animated: true });
    }
  }, []);

  const showThinking = agentStatus === 'running';

  const renderEmptyState = useCallback(() => (
    <View style={s.emptyState}>
      <Text style={s.emptyIcon}>{'\u2728'}</Text>
      <Text style={s.emptyTitle}>Demo Session</Text>
      <Text style={s.emptySubtitle}>Experience how Vibe Mobile works{'\n'}with a simulated desktop agent</Text>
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
          <View style={[s.statusDot, { backgroundColor: '#FF8205' }]} />
          <Text style={s.statusLabel}>Demo Mode</Text>
        </View>
        {agentStatus !== 'idle' && (
          <View style={s.agentBadge}>
            <Text style={s.agentBadgeText}>
              {agentStatus === 'running' ? 'Thinking' : 'Awaiting'}
            </Text>
          </View>
        )}
      </View>

      {/* Demo banner */}
      <View style={s.demoBanner}>
        <Text style={s.demoBannerText}>This is a demo — no real agent connected</Text>
      </View>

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

        {showScrollBtn && (
          <TouchableOpacity style={s.scrollBtn} onPress={scrollToBottom} activeOpacity={0.8}>
            <Text style={s.scrollBtnText}>{'\u2193'}</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Input */}
      <View style={[s.inputBar, { paddingBottom: Math.max(insets.bottom, 8) }]}>
        <TextInput
          style={s.input}
          value={text}
          onChangeText={setText}
          placeholder={'Message\u2026'}
          placeholderTextColor="#6A7282"
          maxLength={4000}
          onSubmitEditing={sendMessage}
          returnKeyType="send"
        />
        <TouchableOpacity
          style={[s.sendBtn, !text.trim() && s.sendBtnDisabled]}
          onPress={sendMessage}
          disabled={!text.trim()}
          activeOpacity={0.7}
        >
          <Text style={s.sendIcon}>{'\u2191'}</Text>
        </TouchableOpacity>
      </View>
      <PermissionPrompt onDemoResponse={handlePermission} />
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#1E1E1E' },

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
  statusLabel: { fontSize: 13, color: '#FF8205', fontWeight: '600' },
  agentBadge: {
    backgroundColor: '#FA500F20',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  agentBadgeText: { fontSize: 11, color: '#FA500F', fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5 },

  demoBanner: {
    paddingVertical: 6,
    paddingHorizontal: 16,
    backgroundColor: '#FF820518',
    borderBottomWidth: 1,
    borderBottomColor: '#FF820530',
    alignItems: 'center',
  },
  demoBannerText: { color: '#FF8205', fontSize: 12, fontWeight: '500' },

  listContainer: { flex: 1 },
  list: { padding: 12, paddingBottom: 8 },
  listEmpty: { flex: 1 },

  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 40,
  },
  emptyIcon: { fontSize: 40, marginBottom: 16 },
  emptyTitle: { fontSize: 20, fontWeight: '700', color: '#FFFFFF', marginBottom: 8 },
  emptySubtitle: { fontSize: 14, color: '#6A7282', textAlign: 'center', lineHeight: 20 },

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
