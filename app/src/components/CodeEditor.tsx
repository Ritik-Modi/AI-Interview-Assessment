'use client'

import { useCallback } from 'react'
import Editor, { OnMount } from '@monaco-editor/react'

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
}

interface CodeEditorProps {
  value: string
  onChange: (value: string) => void
  language: string
}

export default function CodeEditor({ value, onChange, language }: CodeEditorProps) {
  const handleMount: OnMount = useCallback((ed) => {
    ed.focus()
  }, [])

  return (
    <Editor
      height="100%"
      language={LANGUAGE_MAP[language] || 'python'}
      value={value || ''}
      onChange={(v) => onChange(v ?? '')}
      onMount={handleMount}
      theme="vs-dark"
      options={{
        fontSize: 13,
        fontFamily: '"Fira Code", "Cascadia Code", Menlo, monospace',
        lineHeight: 1.7,
        minimap: { enabled: false },
        scrollBeyondLastLine: false,
        padding: { top: 16, bottom: 16 },
        wordWrap: 'on',
        tabSize: 4,
        automaticLayout: true,
        suggestOnTriggerCharacters: true,
        quickSuggestions: true,
      }}
    />
  )
}

export { LANGUAGE_MAP }
