import { NotificationChannel } from "@prisma/client";

// Whom a broadcast did not reach, in words, from the route's `withoutAddress` (task 0069). The Broadcast Composer and Quick Alert say it the same way.

/// "3 people in this audience have no phone number on record."
export function withoutAddressMessage(channel: NotificationChannel, withoutAddress: number): string {
  const what = channel === NotificationChannel.EMAIL ? "email address" : "phone number";
  const many = withoutAddress !== 1;
  return `${withoutAddress} ${many ? "people" : "person"} in this audience ${many ? "have" : "has"} no ${what} on record.`;
}

/// What the person is told when a broadcast has no one to go to: how many people in the audience have no address for the channel, and what to do about it.
export function nobodyMessage(channel: NotificationChannel, withoutAddress: number): string {
  if (withoutAddress === 0) return "Nothing was sent: nobody is in this audience.";
  return `Nothing was sent. ${withoutAddressMessage(channel, withoutAddress)} Add it to their record, or choose another channel.`;
}
