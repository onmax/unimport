import { describe, expect, it, vi } from 'vitest'
import { createUnimport } from '../src'
import * as regexp from '../src/regexp'

describe('context', () => {
  it('should not re-export types', async () => {
    const unimport = createUnimport({
      imports: [
        { name: 'default', from: 'jquery', as: '$' },
        { name: 'foo', from: 'foo', as: 'disabled', disabled: true },
        { name: 'FOO', from: 'vue', type: true },
      ],
      presets: [
        {
          from: 'vue',
          imports: ['ref', 'reactive', 'computed', { name: 'Ref', type: true }],
        },
      ],
    })

    expect(await unimport.toExports()).toMatchInlineSnapshot(`
      "export { ref, reactive, computed } from 'vue';
      export { default as $ } from 'jquery';"
    `)
  })

  it('reuses strippedCode from detectImportsRegex when injectAtEnd or mergeExisting is enabled', async () => {
    const stripSpy = vi.spyOn(regexp, 'stripCommentsAndStrings')
    try {
      const ctx = createUnimport({
        imports: [
          { name: 'ref', from: 'vue' },
          { name: 'computed', from: 'vue' },
        ],
        injectAtEnd: true,
        mergeExisting: true,
      })

      const code = [
        `// import { fake } from 'vue'`,
        `import { watch } from 'vue'`,
        `const x = ref(1)`,
        `const y = computed(() => x.value)`,
      ].join('\n')

      const result = await ctx.injectImports(code, '/x/comp.ts')
      expect(stripSpy).toHaveBeenCalledTimes(1)
      expect(result.code).toContain(`import { ref, computed, watch } from 'vue'`)
      expect(result.code).toContain(`// import { fake } from 'vue'`)
    }
    finally {
      stripSpy.mockRestore()
    }
  })

  it('does not reuse fillChar-masked strippedCode if matchImports clears virtualImports', async () => {
    const stripSpy = vi.spyOn(regexp, 'stripCommentsAndStrings')
    try {
      const ctx = createUnimport({
        imports: [{ name: 'ref', from: 'vue' }],
        virtualImports: ['#imports'],
        mergeExisting: true,
        addons: [
          {
            matchImports(_names, matched) {
              this.options.virtualImports = []
              return matched
            },
          },
        ],
      })

      const code = 'const t = `\nimport { watch } from \'vue\'\n`\nconst x = ref(1)'
      const result = await ctx.injectImports(code, '/x/comp.tsx')
      expect(stripSpy).toHaveBeenCalledTimes(2)
      expect(result.code).toBe(`import { ref } from 'vue';\n${code}`)
    }
    finally {
      stripSpy.mockRestore()
    }
  })
})
