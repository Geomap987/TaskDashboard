export interface BoardEventSubscriber {
  sendVersion(version: number): void
  keepAlive(): void
  close(): void
}

interface Subscription {
  sessionToken: string
  subscriber: BoardEventSubscriber
}

export class BoardEventHub {
  private readonly subscriptions = new Set<Subscription>()

  subscribe(
    sessionToken: string,
    subscriber: BoardEventSubscriber,
  ): () => void {
    const subscription = { sessionToken, subscriber }
    this.subscriptions.add(subscription)
    return () => this.subscriptions.delete(subscription)
  }

  publish(version: number): void {
    for (const subscription of [...this.subscriptions]) {
      try {
        subscription.subscriber.sendVersion(version)
      } catch {
        this.closeSubscription(subscription)
      }
    }
  }

  keepAlive(): void {
    for (const subscription of [...this.subscriptions]) {
      try {
        subscription.subscriber.keepAlive()
      } catch {
        this.closeSubscription(subscription)
      }
    }
  }

  closeSession(sessionToken: string | undefined): void {
    if (sessionToken === undefined) return
    for (const subscription of [...this.subscriptions]) {
      if (subscription.sessionToken === sessionToken) {
        this.closeSubscription(subscription)
      }
    }
  }

  closeInvalidSessions(isValid: (sessionToken: string) => boolean): void {
    for (const subscription of [...this.subscriptions]) {
      if (!isValid(subscription.sessionToken)) {
        this.closeSubscription(subscription)
      }
    }
  }

  closeAll(): void {
    for (const subscription of [...this.subscriptions]) {
      this.closeSubscription(subscription)
    }
  }

  private closeSubscription(subscription: Subscription): void {
    this.subscriptions.delete(subscription)
    subscription.subscriber.close()
  }
}
