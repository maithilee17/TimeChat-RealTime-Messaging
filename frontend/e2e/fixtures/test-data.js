export function generateUser(prefix = 'user') {
  const rand = Math.random().toString(36).substring(2, 8)
  const timestamp = Date.now()
  return {
    displayName: `${prefix.charAt(0).toUpperCase() + prefix.slice(1)} ${rand}`,
    email: `${prefix}.${timestamp}.${rand}@example.test`,
    password: 'Password123!',
    timezone: 'UTC'
  }
}
