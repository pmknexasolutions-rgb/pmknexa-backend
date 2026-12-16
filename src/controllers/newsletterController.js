import crypto from 'node:crypto'
import { NewsletterSubscriber } from '../models/NewsletterSubscriber.js'
import {
  ValidationError,
  isHoneypotTriggered,
  validateNewsletterInput
} from '../validators/submissionValidators.js'

export function createNewsletterController({
  SubscriberModel = NewsletterSubscriber,
  mailService
} = {}) {
  async function subscribe(req, res) {
    if (isHoneypotTriggered(req.body)) {
      return res.status(200).json({
        ok: true,
        status: 'subscribed',
        message: 'Subscription request processed.'
      })
    }

    const { email, source } = validateNewsletterInput(req.body)

    const existing = await SubscriberModel.findOne({ email })
    if (existing) {
      if (existing.status === 'active') {
        return res.status(200).json({
          ok: true,
          status: 'already_subscribed',
          message: 'This email address is already subscribed to Nexa Journal updates.'
        })
      }

      // Reactivate previously unsubscribed address with a fresh token
      existing.status = 'active'
      existing.source = source
      existing.unsubscribeToken = crypto.randomBytes(32).toString('hex')
      existing.subscribedAt = new Date()
      existing.unsubscribedAt = null

      const emailResult = await mailService.sendNewsletterConfirmation(existing)
      existing.emailNotificationStatus = emailResult.emailNotificationStatus
      existing.emailError = emailResult.emailError
      await existing.save()

      return res.status(200).json({
        ok: true,
        status: 'resubscribed',
        emailNotificationStatus: existing.emailNotificationStatus,
        message:
          existing.emailNotificationStatus === 'sent'
            ? 'Your newsletter subscription has been reactivated and a confirmation email was sent.'
            : 'Your newsletter subscription has been reactivated, though confirmation email delivery failed.'
      })
    }

    const subscriber = await SubscriberModel.create({
      email,
      source,
      status: 'active',
      unsubscribeToken: crypto.randomBytes(32).toString('hex'),
      subscribedAt: new Date(),
      emailNotificationStatus: 'pending'
    })

    const emailResult = await mailService.sendNewsletterConfirmation(subscriber)
    subscriber.emailNotificationStatus = emailResult.emailNotificationStatus
    subscriber.emailError = emailResult.emailError
    await subscriber.save()

    return res.status(201).json({
      ok: true,
      status: 'subscribed',
      emailNotificationStatus: subscriber.emailNotificationStatus,
      message:
        subscriber.emailNotificationStatus === 'sent'
          ? 'Subscribed to Nexa Journal updates and confirmation email sent.'
          : 'Subscribed to Nexa Journal updates, though confirmation email delivery failed.'
    })
  }

  function renderUnsubscribeHtml(title, heading, body) {
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex,nofollow"><title>${title} | PMK Nexa Solutions</title></head><body style="font-family:sans-serif;max-width:520px;margin:60px auto;padding:0 16px;color:#091e39"><h1>${heading}</h1><p>${body}</p></body></html>`
  }

  async function unsubscribe(req, res) {
    const rawToken = req.query?.token ?? req.body?.token ?? ''
    const token = typeof rawToken === 'string' ? rawToken.trim() : ''
    const wantsHtml = req.method === 'GET' && req.accepts(['json', 'html']) === 'html'

    if (!/^[a-f0-9]{64}$/i.test(token)) {
      if (wantsHtml) {
        return res
          .status(400)
          .type('html')
          .send(
            renderUnsubscribeHtml(
              'Invalid unsubscribe link',
              'Invalid unsubscribe link',
              'The unsubscribe link appears incomplete or invalid.'
            )
          )
      }
      throw new ValidationError('Invalid or missing unsubscribe token.', {
        token: 'A valid unsubscribe token is required.'
      })
    }

    const subscriber = await SubscriberModel.findOne({ unsubscribeToken: token })
    if (!subscriber) {
      if (wantsHtml) {
        return res
          .status(404)
          .type('html')
          .send(
            renderUnsubscribeHtml(
              'Unsubscribe link unavailable',
              'Unsubscribe link is no longer active',
              'This unsubscribe link is invalid or has already been replaced by a newer subscription.'
            )
          )
      }
      return res.status(404).json({
        ok: false,
        error: {
          code: 'TOKEN_NOT_FOUND',
          message: 'This unsubscribe link is invalid or is no longer active.'
        }
      })
    }

    const alreadyUnsubscribed = subscriber.status === 'unsubscribed'
    if (!alreadyUnsubscribed) {
      subscriber.status = 'unsubscribed'
      subscriber.unsubscribedAt = new Date()
      await subscriber.save()
    }

    const status = alreadyUnsubscribed ? 'already_unsubscribed' : 'unsubscribed'
    const message = alreadyUnsubscribed
      ? 'This email address is already unsubscribed from Nexa Journal updates.'
      : 'You have been unsubscribed from Nexa Journal updates.'

    if (wantsHtml) {
      return res
        .status(200)
        .type('html')
        .send(
          renderUnsubscribeHtml(
            alreadyUnsubscribed ? 'Already unsubscribed' : 'Unsubscribed',
            alreadyUnsubscribed ? 'Already unsubscribed' : 'You have been unsubscribed',
            message
          )
        )
    }

    return res.status(200).json({
      ok: true,
      status,
      message
    })
  }

  return { subscribe, unsubscribe }
}
