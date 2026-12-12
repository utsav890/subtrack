import React, { useState } from 'react';
import { Modal } from '../../../components/ui/Modal';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/FormControls';
import { useAppState } from '../../../context/AppStateContext';
import { useToast } from '../../../context/ToastContext';

interface AddMemberModalProps {
  open: boolean;
  onClose: () => void;
}

export const AddMemberModal: React.FC<AddMemberModalProps> = ({ open, onClose }) => {
  const { addMember } = useAppState();
  const { showToast } = useToast();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [upiHandle, setUpiHandle] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  const reset = () => {
    setName('');
    setEmail('');
    setPhone('');
    setUpiHandle('');
    setErrors({});
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: Record<string, string> = {};
    if (!name.trim()) nextErrors.name = 'Member name is required.';
    if (!email.trim() || !email.includes('@')) nextErrors.email = 'Enter a valid email address.';
    if (!phone.trim()) nextErrors.phone = 'Phone number is required for reminders.';
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    setTimeout(() => {
      addMember({ name, email, phone, upiHandle });
      setSubmitting(false);
      showToast({
        variant: 'success',
        title: `${name.trim()} added to group`,
        description: 'They can now be assigned to subscription splits.',
      });
      reset();
      onClose();
    }, 250);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add member"
      description="Add a friend to your shared subscription group (local demo only)."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" form="add-member-form" loading={submitting}>
            Add member
          </Button>
        </>
      }
    >
      <form id="add-member-form" onSubmit={handleSubmit} className="space-y-4">
        <Input
          label="Full name"
          placeholder="e.g. Kabir"
          required
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (errors.name) setErrors((p) => ({ ...p, name: '' }));
          }}
          error={errors.name}
        />
        <Input
          label="Email"
          type="email"
          placeholder="kabir@example.in"
          required
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (errors.email) setErrors((p) => ({ ...p, email: '' }));
          }}
          error={errors.email}
        />
        <Input
          label="Phone"
          placeholder="+91 98450 00000"
          required
          value={phone}
          onChange={(e) => {
            setPhone(e.target.value);
            if (errors.phone) setErrors((p) => ({ ...p, phone: '' }));
          }}
          error={errors.phone}
        />
        <Input
          label="UPI ID (optional)"
          placeholder="kabir@okicici"
          hint="Used for quick payment matching in Phase 2."
          value={upiHandle}
          onChange={(e) => setUpiHandle(e.target.value)}
        />
      </form>
    </Modal>
  );
};
