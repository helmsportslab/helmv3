import { MessageSquare } from 'lucide-react';
import { Button } from '../../ui/Button';

/** The coach's way to the player whose course history this is: Messages with the player picked. Short on the phone. */
export function MessagePlayer({ who, message, phone }: { who: string; message: string; phone: boolean }) {
  return (
    <Button data-ctl="CTL-P011-020" variant="secondary" leftIcon={MessageSquare} href={message} aria={phone ? { label: `Message ${who}` } : undefined}>
      {phone ? 'Message' : `Message ${who}`}
    </Button>
  );
}
