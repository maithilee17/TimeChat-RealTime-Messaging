import { Client } from '@stomp/stompjs'

const explicit = import.meta.env.VITE_WS_URL
const defaultUrl = () => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`
export function createSocket({ onConnect, onDisconnect, onError }) {
  const client = new Client({
    brokerURL: explicit || defaultUrl(),
    reconnectDelay: 3000,
    heartbeatIncoming: 10000,
    heartbeatOutgoing: 10000,
    onConnect,
    onWebSocketClose: onDisconnect,
    onStompError: onError,
    onWebSocketError: onError
  })
  return client
}
