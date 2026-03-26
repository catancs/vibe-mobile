import { View, Text, StyleSheet, TouchableOpacity, Animated } from 'react-native';
import { useState, useRef, useEffect } from 'react';
import type { DecryptedMessage } from '../store/sessions';

function formatInput(input: unknown): string {
  if (typeof input === 'string') return input;
  try {
    const str = JSON.stringify(input, null, 2);
    if (str.length > 600) return str.slice(0, 600) + '\n\u2026';
    return str;
  } catch {
    return String(input);
  }
}

// Lightweight inline markdown renderer — handles code blocks, inline code, bold, italic, lists
function MarkdownText({ content }: { content: string }) {
  // Split by fenced code blocks first
  const parts = content.split(/(```[\s\S]*?```)/g);

  return (
    <View>
      {parts.map((part, i) => {
        // Fenced code block
        if (part.startsWith('```') && part.endsWith('```')) {
          const inner = part.slice(3, -3);
          // Remove optional language identifier on first line
          const firstNewline = inner.indexOf('\n');
          const code = firstNewline >= 0 ? inner.slice(firstNewline + 1) : inner;
          return (
            <View key={i} style={md.codeBlock}>
              <Text style={md.codeBlockText}>{code.trim()}</Text>
            </View>
          );
        }

        // Inline text with formatting
        return <InlineMarkdown key={i} text={part} />;
      })}
    </View>
  );
}

function InlineMarkdown({ text }: { text: string }) {
  // Split into lines for list detection
  const lines = text.split('\n');
  const elements: React.ReactNode[] = [];

  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];

    // Blank lines
    if (line.trim() === '') {
      if (li < lines.length - 1) elements.push(<View key={`sp-${li}`} style={md.spacer} />);
      continue;
    }

    // Headings
    const headingMatch = line.match(/^(#{1,3})\s+(.*)/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const headingStyle = level === 1 ? md.h1 : level === 2 ? md.h2 : md.h3;
      elements.push(<Text key={`h-${li}`} style={headingStyle}>{headingMatch[2]}</Text>);
      continue;
    }

    // Bullet lists
    const bulletMatch = line.match(/^(\s*)[-*]\s+(.*)/);
    if (bulletMatch) {
      elements.push(
        <View key={`bl-${li}`} style={md.listItem}>
          <Text style={md.bullet}>{'\u2022'}</Text>
          <Text style={md.bodyText}><FormatInline text={bulletMatch[2]} /></Text>
        </View>
      );
      continue;
    }

    // Numbered lists
    const numMatch = line.match(/^(\s*)\d+\.\s+(.*)/);
    if (numMatch) {
      elements.push(
        <View key={`nl-${li}`} style={md.listItem}>
          <Text style={md.bulletNum}>{line.match(/^\s*(\d+)/)![1]}.</Text>
          <Text style={md.bodyText}><FormatInline text={numMatch[2]} /></Text>
        </View>
      );
      continue;
    }

    // Regular paragraph line
    elements.push(
      <Text key={`p-${li}`} style={md.bodyText}><FormatInline text={line} /></Text>
    );
  }

  return <>{elements}</>;
}

// Handles inline formatting: `code`, **bold**, *italic*
function FormatInline({ text }: { text: string }) {
  // Match inline code, bold, and italic
  const regex = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g;
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match;

  while ((match = regex.exec(text)) !== null) {
    // Text before match
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }

    const m = match[0];
    if (m.startsWith('`')) {
      parts.push(<Text key={match.index} style={md.inlineCode}>{m.slice(1, -1)}</Text>);
    } else if (m.startsWith('**')) {
      parts.push(<Text key={match.index} style={md.bold}>{m.slice(2, -2)}</Text>);
    } else if (m.startsWith('*')) {
      parts.push(<Text key={match.index} style={md.italic}>{m.slice(1, -1)}</Text>);
    }

    lastIndex = match.index + m.length;
  }

  // Remaining text
  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return <>{parts}</>;
}

function ToolCallCard({ msg }: { msg: DecryptedMessage }) {
  const ev = msg.event;
  if (ev.type !== 'tool-call-start') return null;
  const [expanded, setExpanded] = useState(false);

  return (
    <View style={s.toolCard}>
      <TouchableOpacity style={s.toolHeader} onPress={() => setExpanded(!expanded)} activeOpacity={0.7}>
        <View style={s.toolHeaderLeft}>
          <View style={s.toolDot} />
          <Text style={s.toolName} numberOfLines={1}>{ev.tool}</Text>
        </View>
        <Text style={s.toolChevron}>{expanded ? '\u25B4' : '\u25BE'}</Text>
      </TouchableOpacity>
      {expanded && (
        <View style={s.toolBody}>
          <Text style={s.toolCode}>{formatInput(ev.input)}</Text>
        </View>
      )}
    </View>
  );
}

function ToolResultCard({ msg }: { msg: DecryptedMessage }) {
  const ev = msg.event;
  if (ev.type !== 'tool-call-end') return null;
  const [expanded, setExpanded] = useState(false);
  const isError = (ev as { status?: string }).status === 'error';

  return (
    <View style={[s.toolCard, s.toolResultCard]}>
      <TouchableOpacity style={s.toolHeader} onPress={() => setExpanded(!expanded)} activeOpacity={0.7}>
        <View style={s.toolHeaderLeft}>
          <Text style={[s.toolStatusIcon, isError && s.toolErrorIcon]}>
            {isError ? '\u2717' : '\u2713'}
          </Text>
          <Text style={s.toolName} numberOfLines={1}>{ev.tool}</Text>
        </View>
        <Text style={s.toolChevron}>{expanded ? '\u25B4' : '\u25BE'}</Text>
      </TouchableOpacity>
      {expanded && (
        <View style={s.toolBody}>
          <Text style={[s.toolCode, isError && s.toolErrorText]}>
            {formatInput((ev as { output?: unknown }).output)}
          </Text>
        </View>
      )}
    </View>
  );
}

function PermissionRequestCard({ msg }: { msg: DecryptedMessage }) {
  const ev = msg.event;
  if (ev.type !== 'permission-request') return null;

  return (
    <View style={[s.toolCard, s.permissionCard]}>
      <View style={s.toolHeader}>
        <View style={s.toolHeaderLeft}>
          <Text style={s.permissionIcon}>{'\u26A0\uFE0F'}</Text>
          <Text style={s.toolName}>Permission: {ev.tool}</Text>
        </View>
      </View>
    </View>
  );
}

function ThinkingDots() {
  const dot1 = useRef(new Animated.Value(0.3)).current;
  const dot2 = useRef(new Animated.Value(0.3)).current;
  const dot3 = useRef(new Animated.Value(0.3)).current;

  useEffect(() => {
    const animate = (dot: Animated.Value, delay: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(dot, { toValue: 1, duration: 400, useNativeDriver: true }),
          Animated.timing(dot, { toValue: 0.3, duration: 400, useNativeDriver: true }),
        ])
      );
    const a1 = animate(dot1, 0);
    const a2 = animate(dot2, 150);
    const a3 = animate(dot3, 300);
    a1.start(); a2.start(); a3.start();
    return () => { a1.stop(); a2.stop(); a3.stop(); };
  }, []);

  return (
    <View style={s.thinkingRow}>
      <View style={s.thinkingBubble}>
        {[dot1, dot2, dot3].map((dot, i) => (
          <Animated.View key={i} style={[s.thinkingDot, { opacity: dot }]} />
        ))}
      </View>
    </View>
  );
}

export { ThinkingDots };

export function MessageBubble({ msg }: { msg: DecryptedMessage }) {
  const isUser = msg.role === 'user';
  const ev = msg.event;

  if (ev.type === 'tool-call-start') return <ToolCallCard msg={msg} />;
  if (ev.type === 'tool-call-end') return <ToolResultCard msg={msg} />;
  if (ev.type === 'permission-request') return <PermissionRequestCard msg={msg} />;
  if (ev.type === 'file') {
    return (
      <View style={s.fileRow}>
        <View style={s.fileBadge}>
          <Text style={s.fileIcon}>{'\uD83D\uDCC4'}</Text>
          <Text style={s.filePath} numberOfLines={1}>{ev.path}</Text>
        </View>
      </View>
    );
  }

  const content = ev.type === 'text' ? ev.content : ev.type;

  // Agent messages get markdown rendering
  if (!isUser) {
    return (
      <View style={s.bubbleRow}>
        <View style={[s.bubble, s.agentBubble]}>
          <MarkdownText content={content} />
        </View>
      </View>
    );
  }

  return (
    <View style={[s.bubbleRow, s.bubbleRowUser]}>
      <View style={[s.bubble, s.userBubble]}>
        <Text style={[s.text, s.textUser]}>{content}</Text>
      </View>
    </View>
  );
}

// Markdown styles
const md = StyleSheet.create({
  bodyText: { fontSize: 15, lineHeight: 22, color: '#E5E5EA' },
  bold: { fontWeight: '700', color: '#FFFFFF' },
  italic: { fontStyle: 'italic' },
  inlineCode: {
    backgroundColor: '#1E1E1E',
    color: '#FF8205',
    fontFamily: 'Courier',
    fontSize: 13,
    borderRadius: 3,
  },
  codeBlock: {
    backgroundColor: '#1E1E1E',
    borderRadius: 8,
    padding: 10,
    marginVertical: 6,
    borderWidth: 1,
    borderColor: '#3C3C3C',
  },
  codeBlockText: {
    fontFamily: 'Courier',
    fontSize: 12,
    lineHeight: 18,
    color: '#99A1AF',
  },
  h1: { fontSize: 20, fontWeight: '700', color: '#FFFFFF', marginVertical: 4 },
  h2: { fontSize: 18, fontWeight: '700', color: '#FFFFFF', marginVertical: 3 },
  h3: { fontSize: 16, fontWeight: '600', color: '#FFFFFF', marginVertical: 2 },
  listItem: { flexDirection: 'row', marginVertical: 2 },
  bullet: { color: '#FA500F', fontSize: 14, marginRight: 8, marginTop: 1, width: 12 },
  bulletNum: { color: '#FA500F', fontSize: 13, fontWeight: '600', marginRight: 6, marginTop: 1, width: 18 },
  spacer: { height: 6 },
});

const s = StyleSheet.create({
  // Message bubbles
  bubbleRow: { flexDirection: 'row', justifyContent: 'flex-start', marginVertical: 3 },
  bubbleRowUser: { justifyContent: 'flex-end' },
  bubble: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18, maxWidth: '82%' },
  userBubble: {
    backgroundColor: '#FA500F',
    borderBottomRightRadius: 4,
  },
  agentBubble: {
    backgroundColor: '#262626',
    borderBottomLeftRadius: 4,
    borderWidth: 1,
    borderColor: '#3C3C3C',
    maxWidth: '90%',
  },
  text: { fontSize: 15, lineHeight: 21 },
  textUser: { color: '#FFFFFF' },

  // Tool call cards
  toolCard: {
    marginVertical: 4,
    marginHorizontal: 4,
    backgroundColor: '#262626',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#3C3C3C',
    overflow: 'hidden',
  },
  toolResultCard: {},
  permissionCard: {
    borderColor: '#FF8205',
    borderWidth: 1,
  },
  toolHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  toolHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  toolDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#FA500F',
    marginRight: 8,
  },
  toolName: {
    fontSize: 13,
    fontWeight: '600',
    color: '#99A1AF',
    fontFamily: 'Courier',
    flex: 1,
  },
  toolChevron: {
    fontSize: 12,
    color: '#6A7282',
    marginLeft: 8,
  },
  toolStatusIcon: {
    fontSize: 13,
    color: '#79CB8E',
    marginRight: 8,
    fontWeight: '700',
  },
  toolErrorIcon: {
    color: '#E30613',
  },
  permissionIcon: {
    fontSize: 14,
    marginRight: 8,
  },
  toolBody: {
    paddingHorizontal: 12,
    paddingBottom: 10,
    borderTopWidth: 1,
    borderTopColor: '#3C3C3C',
    paddingTop: 8,
  },
  toolCode: {
    fontSize: 11,
    fontFamily: 'Courier',
    color: '#99A1AF',
    lineHeight: 16,
  },
  toolErrorText: {
    color: '#E30613',
  },

  // File badge
  fileRow: { marginVertical: 3 },
  fileBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: '#262626',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: '#3C3C3C',
  },
  fileIcon: { fontSize: 13, marginRight: 6 },
  filePath: { fontSize: 12, fontFamily: 'Courier', color: '#FA500F' },

  // Thinking dots
  thinkingRow: { flexDirection: 'row', justifyContent: 'flex-start', marginVertical: 3 },
  thinkingBubble: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#262626',
    borderRadius: 18,
    borderBottomLeftRadius: 4,
    borderWidth: 1,
    borderColor: '#3C3C3C',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 5,
  },
  thinkingDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#FA500F',
  },
});
