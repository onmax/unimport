import type { Program } from 'estree'
import type MagicString from 'magic-string'
import type { InjectImportsOptions, UnimportContext } from './types'
import { pathToFileURL } from 'node:url'
import { importModule, isPackageExists, resolveModule } from 'local-pkg'
import { createEstreeDetector } from './detect-estree'

type ParseSync = (filename: string, sourceText: string, options?: { sourceType?: 'module' | 'script', experimentalRawTransfer?: boolean } | null) => { program: unknown }

let detectorPromise: ReturnType<typeof loadDetector> | undefined

/**
 * `oxc-parser` can hand the AST over through raw transfer, which skips the JSON round trip
 * that `rolldown/utils` uses and is several times faster. Returns `undefined` when
 * `oxc-parser` is not installed or the platform does not support raw transfer.
 */
async function loadRawTransferParseSync(paths: string[]): Promise<ParseSync | undefined> {
  if (!isPackageExists('oxc-parser', { paths }))
    return
  const resolved = resolveModule('oxc-parser', { paths })
  const url = resolved ? pathToFileURL(resolved).href : 'oxc-parser'
  const { parseSync, rawTransferSupported } = await importModule<{ parseSync: ParseSync, rawTransferSupported?: () => boolean }>(url)
  if (!rawTransferSupported?.())
    return
  return (filename, sourceText, options) => {
    try {
      return parseSync(filename, sourceText, { ...options, experimentalRawTransfer: true })
    }
    catch {
      // the raw transfer buffer could not be allocated, or the source is too long for it
      return parseSync(filename, sourceText, options)
    }
  }
}

async function loadParseSync(paths: string[]): Promise<ParseSync> {
  const rawTransferParseSync = await loadRawTransferParseSync(paths)
  if (rawTransferParseSync)
    return rawTransferParseSync
  if (isPackageExists('rolldown', { paths })) {
    const resolved = resolveModule('rolldown/utils', { paths })
    const url = resolved ? pathToFileURL(resolved).href : 'rolldown/utils'
    return (await importModule<{ parseSync: ParseSync }>(url)).parseSync
  }
  if (isPackageExists('oxc-parser', { paths })) {
    const resolved = resolveModule('oxc-parser', { paths })
    const url = resolved ? pathToFileURL(resolved).href : 'oxc-parser'
    return (await importModule<{ parseSync: ParseSync }>(url)).parseSync
  }
  throw new Error(
    '[unimport] the `oxc` parser requires either `rolldown` or `oxc-parser` to be installed.',
  )
}

async function loadDetector() {
  const parseSync = await loadParseSync([import.meta.url])
  return createEstreeDetector((code, id) => parseSync(id ? id.replace(/\?.*$/, '') : '', code, { sourceType: 'module' }).program as Program)
}

export async function detectImportsOxc(
  code: string | MagicString,
  ctx: UnimportContext,
  options?: InjectImportsOptions,
  id?: string,
) {
  detectorPromise ??= loadDetector()
  const detector = await detectorPromise
  return detector(code, ctx, options, id)
}
