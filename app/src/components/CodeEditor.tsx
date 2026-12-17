'use client';
// Monaco in the Paper Lab light theme ('paper-lab'). Load it with next/dynamic and ssr: false.
import { useEffect, useRef } from 'react';
import Editor, { type BeforeMount, type OnMount } from '@monaco-editor/react';

const LANGUAGE_MAP: Record<string, string> = {
  python: 'python',
  javascript: 'javascript',
  typescript: 'typescript',
  java: 'java',
  cpp: 'cpp',
  c: 'c',
  go: 'go',
  rust: 'rust',
  ruby: 'ruby',
};

const beforeMount: BeforeMount = (monaco) => {
  monaco.editor.defineTheme('paper-lab', {
    base: 'vs',
    inherit: true,
    rules: [
      { token: 'keyword', foreground: '7C3AED', fontStyle: 'bold' },
      { token: 'keyword.control', foreground: '7C3AED', fontStyle: 'bold' },
      { token: 'type', foreground: 'C2187A' },
      { token: 'type.identifier', foreground: 'C2187A' },
      { token: 'predefined', foreground: 'C2187A' },
      { token: 'keyword.directive', foreground: 'C2187A' },
      { token: 'string', foreground: '15803D' },
      { token: 'string.escape', foreground: '15803D' },
      { token: 'number', foreground: 'C2410C' },
      { token: 'comment', foreground: '8A857B', fontStyle: 'italic' },
      { token: 'delimiter', foreground: '4D4943' },
    ],
    colors: {
      'editor.background': '#FFFDF7',
      'editor.foreground': '#1F1C18',
      'editor.lineHighlightBackground': '#FFF3C4',
      'editor.lineHighlightBorder': '#00000000',
      'editorLineNumber.foreground': '#B8B2A6',
      'editorLineNumber.activeForeground': '#1F1C18',
      'editorCursor.foreground': '#1F1C18',
      'editor.selectionBackground': '#FFD84D80',
      'editor.inactiveSelectionBackground': '#FFD84D40',
      'editorIndentGuide.background1': '#EEE9DD',
      'editorIndentGuide.activeBackground1': '#D8D2C4',
      'editorGutter.background': '#FFFDF7',
      'scrollbarSlider.background': '#1F1C1820',
      'scrollbarSlider.hoverBackground': '#1F1C1835',
      'editorWidget.background': '#FFFFFF',
      'editorWidget.border': '#E6E1D6',
    },
  });
};

interface CodeEditorProps {
  value: string;
  onChange: (value: string) => void;
  language: string;
  /** Called on Cmd/Ctrl + Enter inside the editor. */
  onRun?: () => void;
  /** Shown while Monaco loads. */
  loading?: React.ReactNode;
}

export default function CodeEditor({ value, onChange, language, onRun, loading }: CodeEditorProps) {
  const runRef = useRef(onRun);
  useEffect(() => {
    runRef.current = onRun;
  }, [onRun]);

  const handleMount: OnMount = (ed, monaco) => {
    ed.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => runRef.current?.());
    ed.focus();
  };

  return (
    <Editor
      height="100%"
      language={LANGUAGE_MAP[language] || 'python'}
      value={value || ''}
      onChange={(v) => onChange(v ?? '')}
      beforeMount={beforeMount}
      onMount={handleMount}
      theme="paper-lab"
      loading={loading ?? <div className="size-full bg-[#FFFDF7]" />}
      options={{
        fontSize: 14,
        fontFamily: "var(--font-mono), 'JetBrains Mono', ui-monospace, Menlo, monospace",
        fontLigatures: true,
        lineHeight: 1.7,
        minimap: { enabled: false },
        scrollBeyondLastLine: false,
        padding: { top: 16, bottom: 16 },
        wordWrap: 'on',
        tabSize: 4,
        automaticLayout: true,
        suggestOnTriggerCharacters: true,
        quickSuggestions: true,
        renderLineHighlight: 'all',
        roundedSelection: true,
        smoothScrolling: true,
        cursorBlinking: 'smooth',
        overviewRulerBorder: false,
        hideCursorInOverviewRuler: true,
        scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10 },
      }}
    />
  );
}

export { LANGUAGE_MAP };
