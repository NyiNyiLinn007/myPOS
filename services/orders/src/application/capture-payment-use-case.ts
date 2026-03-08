import { conflict, notFound } from '../domain/errors';
import { capturedAmount, type OrderDetail, type OrdersPrincipal } from '../domain/models';

import { actorTypeFromPrincipal, type ApplicationContext } from './context';

export interface CapturePaymentInput {
  principal: OrdersPrincipal;
  orderId: string;
  provider: string;
  providerPaymentId: string;
  idempotencyKey: string;
  amountMinor: number;
  metadata?: Record<string, unknown> | undefined;
}

export class CapturePaymentUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: CapturePaymentInput): Promise<OrderDetail> {
    return this.context.database.withTransaction(async (client) => {
      const existingAttempt = await this.context.repositories.orders.findPaymentAttemptByIdempotency(
        input.orderId,
        input.idempotencyKey,
        client
      );

      if (existingAttempt) {
        const existingOrder = await this.context.repositories.orders.getOrderDetail(
          input.principal.tenantId,
          input.orderId,
          client
        );
        if (!existingOrder) {
          throw notFound('Order not found.');
        }
        return existingOrder;
      }

      const order = await this.context.repositories.orders.findOrderByIdForUpdate(
        input.principal.tenantId,
        input.orderId,
        client
      );

      if (!order) {
        throw notFound('Order not found.');
      }

      if (!['authorized', 'completed'].includes(order.status)) {
        throw conflict('Only authorized or partially captured orders can be captured.', 'order_not_capturable');
      }

      const current = await this.context.repositories.orders.getOrderDetail(
        input.principal.tenantId,
        order.id,
        client
      );

      if (!current) {
        throw notFound('Order not found.');
      }

      const capturedSoFar = capturedAmount(current.payments);

      if (capturedSoFar + input.amountMinor > order.totalMinor) {
        throw conflict('Capture amount exceeds the remaining order balance.', 'capture_exceeds_total');
      }

      await this.context.repositories.orders.createPaymentAttempt(
        {
          amountMinor: input.amountMinor,
          failureCode: null,
          failureMessage: null,
          idempotencyKey: input.idempotencyKey,
          metadata: input.metadata ?? {},
          orderId: order.id,
          paymentType: 'capture',
          provider: input.provider,
          providerPaymentId: input.providerPaymentId,
          status: 'captured'
        },
        client
      );

      const capturedAfter = capturedSoFar + input.amountMinor;

      if (capturedAfter >= order.totalMinor && order.status !== 'completed') {
        await this.context.repositories.orders.updateOrderSnapshot(
          {
            orderId: order.id,
            status: 'completed'
          },
          client
        );

        await this.context.repositories.orders.appendStatusHistory(
          {
            actorId: input.principal.sub,
            actorType: actorTypeFromPrincipal(input.principal),
            metadata: {
              amountMinor: input.amountMinor,
              provider: input.provider,
              providerPaymentId: input.providerPaymentId
            },
            nextStatus: 'completed',
            orderId: order.id,
            previousStatus: order.status,
            reason: 'payment_captured'
          },
          client
        );
      }

      await this.context.repositories.outbox.enqueue(
        {
          eventKey: order.id,
          payload: {
            amountMinor: input.amountMinor,
            capturedMinor: capturedAfter,
            orderId: order.id,
            provider: input.provider,
            providerPaymentId: input.providerPaymentId,
            tenantId: order.tenantId
          },
          topic: 'orders.payment.captured'
        },
        client
      );

      if (capturedAfter >= order.totalMinor) {
        await this.context.repositories.outbox.enqueue(
          {
            eventKey: order.id,
            payload: {
              orderId: order.id,
              tenantId: order.tenantId,
              totalMinor: order.totalMinor
            },
            topic: 'orders.order.completed'
          },
          client
        );
      }

      this.context.metrics.paymentCounter.inc({ operation: 'capture', outcome: 'success' });

      const detail = await this.context.repositories.orders.getOrderDetail(
        input.principal.tenantId,
        order.id,
        client
      );

      if (!detail) {
        throw new Error('Captured order could not be loaded.');
      }

      return detail;
    });
  }
}
