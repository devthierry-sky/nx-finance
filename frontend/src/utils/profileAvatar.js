export const AVATAR_UPDATED_EVENT = 'nx-finance:avatar-updated'

function avatarKey(userId) {
  return `nx_profile_avatar:${userId || 'default'}`
}

export function getProfileAvatar(userId) {
  try {
    return localStorage.getItem(avatarKey(userId)) || ''
  } catch {
    return ''
  }
}

export function setProfileAvatar(userId, dataUrl) {
  try {
    if (dataUrl) {
      localStorage.setItem(avatarKey(userId), dataUrl)
    } else {
      localStorage.removeItem(avatarKey(userId))
    }
  } catch {
    // Ignora falha de armazenamento local
  }
  if (typeof globalThis.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
    globalThis.dispatchEvent(new CustomEvent(AVATAR_UPDATED_EVENT))
  }
}

export function resizeAvatarFile(file, maxSize = 256) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Não foi possível ler a imagem.'))
    reader.onload = () => {
      const img = new Image()
      img.onerror = () => reject(new Error('Arquivo de imagem inválido.'))
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height))
        const width = Math.max(1, Math.round(img.width * scale))
        const height = Math.max(1, Math.round(img.height * scale))
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          resolve(String(reader.result || ''))
          return
        }
        ctx.drawImage(img, 0, 0, width, height)
        resolve(canvas.toDataURL('image/webp', 0.85))
      }
      img.src = String(reader.result || '')
    }
    reader.readAsDataURL(file)
  })
}
