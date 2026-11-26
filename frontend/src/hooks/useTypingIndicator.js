import { useEffect, useRef, useState, useCallback } from 'react'

export function useTypingIndicator({ conversationId, currentUserId, publishTyping }) {
  const [isPartnerTyping, setIsPartnerTyping] = useState(false)
  const partnerTimerRef = useRef(null)
  const isTypingSentRef = useRef(false)
  const stopTypingTimerRef = useRef(null)
  const lastSentTimeRef = useRef(0)

  // Clear typing state when conversation changes
  useEffect(() => {
    setIsPartnerTyping(false)
    if (partnerTimerRef.current) clearTimeout(partnerTimerRef.current)
    if (stopTypingTimerRef.current) clearTimeout(stopTypingTimerRef.current)
    isTypingSentRef.current = false
    lastSentTimeRef.current = 0
  }, [conversationId])

  // Handle incoming typing event from partner
  const handleTypingEvent = useCallback(
    event => {
      if (!event || event.userId === currentUserId) return

      if (event.typing) {
        setIsPartnerTyping(true)
        if (partnerTimerRef.current) clearTimeout(partnerTimerRef.current)
        partnerTimerRef.current = setTimeout(() => {
          setIsPartnerTyping(false)
        }, 1800)
      } else {
        setIsPartnerTyping(false)
        if (partnerTimerRef.current) clearTimeout(partnerTimerRef.current)
      }
    },
    [currentUserId]
  )

  // Send throttled typing: true
  const onUserTyping = useCallback(() => {
    if (!conversationId || !publishTyping) return

    const now = Date.now()
    if (!isTypingSentRef.current || now - lastSentTimeRef.current > 1000) {
      publishTyping({ conversationId, typing: true })
      isTypingSentRef.current = true
      lastSentTimeRef.current = now
    }

    // Schedule stop typing after inactivity
    if (stopTypingTimerRef.current) clearTimeout(stopTypingTimerRef.current)
    stopTypingTimerRef.current = setTimeout(() => {
      if (isTypingSentRef.current) {
        publishTyping({ conversationId, typing: false })
        isTypingSentRef.current = false
      }
    }, 1500)
  }, [conversationId, publishTyping])

  // Explicit stop typing (on send or blur)
  const stopTyping = useCallback(() => {
    if (stopTypingTimerRef.current) clearTimeout(stopTypingTimerRef.current)
    if (isTypingSentRef.current && conversationId && publishTyping) {
      publishTyping({ conversationId, typing: false })
      isTypingSentRef.current = false
    }
  }, [conversationId, publishTyping])

  return {
    isPartnerTyping,
    handleTypingEvent,
    onUserTyping,
    stopTyping
  }
}
