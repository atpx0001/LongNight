import assert from 'node:assert/strict';

const timeoutMs = 4000;

export class Client {
  static async connect(endpoint) {
    const client = new Client(endpoint);
    try {
      await client.ready;
      return client;
    } catch (error) {
      client.close();
      throw error;
    }
  }

  constructor(endpoint) {
    this.socket = new WebSocket(endpoint);
    this.events = [];
    this.waiters = new Set();
    this.requestNumber = 0;
    this.ready = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('WebSocket connect timeout')), timeoutMs);
      this.socket.addEventListener('open', () => {
        clearTimeout(timer);
        resolve();
      }, { once: true });
      this.socket.addEventListener('error', () => {
        clearTimeout(timer);
        reject(new Error('WebSocket failed to open at ' + endpoint));
      }, { once: true });
    });
    this.socket.addEventListener('message', ({ data }) => {
      const event = JSON.parse(data);
      this.events.push(event);
      if (this.events.length > 2048) this.events.shift();
      for (const waiter of this.waiters) {
        waiter(event);
      }
    });
  }

  wait(type, predicate = () => true, timeout = timeoutMs) {
    const matches = (event) => event.type === type && predicate(event);
    const seen = this.events.find(matches);
    if (seen) {
      return Promise.resolve(seen);
    }

    return new Promise((resolve, reject) => {
      const onEvent = (event) => {
        if (matches(event)) {
          clearTimeout(timer);
          this.waiters.delete(onEvent);
          resolve(event);
        }
      };
      const timer = setTimeout(() => {
        this.waiters.delete(onEvent);
        reject(new Error('Timed out waiting for ' + type));
      }, timeout);
      this.waiters.add(onEvent);
    });
  }

  send(type, fields) {
    this.socket.send(JSON.stringify({ type, ...fields }));
  }

  request(type, fields, responseType) {
    const requestId = String(++this.requestNumber);
    this.send(type, { ...fields, requestId });
    return this.wait(responseType, (event) => event.requestId === requestId);
  }

  async expectError(type, fields, code) {
    const response = await this.request(type, fields, 'error');
    assert.equal(response.code, code);
    return response;
  }

  close() {
    this.socket.close();
  }
}

