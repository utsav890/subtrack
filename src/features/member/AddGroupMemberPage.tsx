import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Users } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { PageWrap, StaggerGroup, memberListItemVariants } from '../../components/ui/Motion';
import { motion } from 'framer-motion';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { apiClient } from '../../services/apiClient';
import './AddGroupMemberPage.css';

type PageState = 'loading' | 'ready' | 'load-error' | 'denied';

function getApiStatusCode(error: unknown): number | undefined {
  if (
    typeof error === 'object'
    && error !== null
    && 'statusCode' in error
    && typeof error.statusCode === 'number'
  ) {
    return error.statusCode;
  }
  return undefined;
}

export const AddGroupMemberPage: React.FC = () => {
  const { groupId } = useParams<{ groupId: string }>();
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [pageState, setPageState] = useState<PageState>('loading');
  const [groupName, setGroupName] = useState('');
  const [canReturnToGroup, setCanReturnToGroup] = useState(false);
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState('');
  const [requestError, setRequestError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    if (!groupId || !user?.id) {
      setPageState('load-error');
      return () => {
        cancelled = true;
      };
    }

    const loadGroup = async () => {
      setPageState('loading');
      try {
        const [groupData, members] = await Promise.all([
          apiClient.getGroup(groupId),
          apiClient.listGroupMembers(groupId),
        ]);
        if (cancelled) return;

        setGroupName(groupData.group.name);
        const currentMember = members.find((member) => member.userId === user.id);
        setCanReturnToGroup(Boolean(currentMember));
        if (currentMember?.role.toUpperCase() !== 'ADMIN') {
          setPageState('denied');
          return;
        }
        setPageState('ready');
      } catch (error) {
        if (cancelled) return;
        setPageState(getApiStatusCode(error) === 403 ? 'denied' : 'load-error');
      }
    };

    void loadGroup();
    return () => {
      cancelled = true;
    };
  }, [groupId, retryKey, user?.id]);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!groupId || submitting) return;

    setEmailError('');
    setRequestError('');
    setSubmitting(true);
    try {
      const member = await apiClient.addGroupMember(groupId, { email: email.trim() });
      showToast({
        variant: 'success',
        title: 'Member added',
        description: `${member.name} can now access ${groupName}.`,
      });
      navigate(`/member/groups/${groupId}?tab=members`);
    } catch (error) {
      const statusCode = getApiStatusCode(error);
      if (statusCode === 404) {
        setEmailError('No SubTrack account uses this email. Check it and try again.');
      } else if (statusCode === 409) {
        setEmailError('This account is already a member of the group.');
      } else if (statusCode === 403) {
        setCanReturnToGroup(false);
        setPageState('denied');
      } else {
        setRequestError('We couldn’t add this account. Your email is still here; try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const returnPath = canReturnToGroup && groupId
    ? `/member/groups/${groupId}?tab=members`
    : '/member/groups';

  return (
    <div className="add-member-page">
      <div className="add-member-page__topline">
        <Link to={returnPath} className="add-member-page__back">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>{canReturnToGroup ? 'Back to members' : 'Back to groups'}</span>
        </Link>
        <span className="add-member-page__index">GROUP ACCESS / 01</span>
      </div>

      {pageState === 'loading' && (
        <div className="add-member-page__state" aria-busy="true">
          <p>Loading group details…</p>
        </div>
      )}

      {pageState === 'load-error' && (
        <section className="add-member-page__state" aria-labelledby="add-member-error-title">
          <p className="add-member-page__eyebrow">GROUP ACCESS</p>
          <h1 id="add-member-error-title">We couldn’t open this group.</h1>
          <p>Check your connection and try again.</p>
          <Button type="button" onClick={() => setRetryKey((value) => value + 1)}>
            Try again
          </Button>
        </section>
      )}

      {pageState === 'denied' && (
        <section className="add-member-page__state" aria-labelledby="add-member-denied-title">
          <p className="add-member-page__eyebrow">GROUP ACCESS</p>
          <h1 id="add-member-denied-title">Only group admins can add people.</h1>
          <p>Ask a group admin to add an existing SubTrack account.</p>
          <Link to={returnPath} className="add-member-page__return">
            {canReturnToGroup ? 'Return to group members' : 'Return to groups'}
          </Link>
        </section>
      )}

      {pageState === 'ready' && (
        <PageWrap className="add-member-page__layout">
          <StaggerGroup respectReducedMotion className="contents">
            <motion.header variants={memberListItemVariants} className="add-member-page__intro">
              <p className="add-member-page__eyebrow">MEMBERS / ADD</p>
              <h1>Good groups start with the right people.</h1>
              <p className="add-member-page__lede">
                Add someone who already uses SubTrack. They’ll get access to this group right away.
              </p>
              <div className="add-member-page__note">
                <Users className="h-5 w-5 shrink-0" aria-hidden="true" />
                <p>
                  <strong>Existing accounts only.</strong>
                  <span> New here? They’ll need to create an account before you can add them.</span>
                </p>
              </div>
            </motion.header>

            <motion.form variants={memberListItemVariants} className="add-member-page__form" onSubmit={handleSubmit}>
              <p className="add-member-page__form-label">ADDING TO</p>
              <h2>{groupName}</h2>
              <label htmlFor="add-member-email">SubTrack account email</label>
              <p id="add-member-email-help" className="add-member-page__help">
                We’ll match the account by email. You can paste it here.
              </p>
              <input
                id="add-member-email"
                type="email"
                inputMode="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  if (emailError) setEmailError('');
                }}
                aria-invalid={Boolean(emailError)}
                aria-describedby="add-member-email-help add-member-email-error"
              />
              <p id="add-member-email-error" className="add-member-page__field-error" aria-live="polite">
                {emailError}
              </p>
              <p className="add-member-page__request-error" role="alert" aria-live="polite">
                {requestError}
              </p>
              <Button type="submit" size="lg" loading={submitting} className="add-member-page__submit">
                Add member to group
              </Button>
              <p className="add-member-page__fine-print">
                They’ll appear in the Members list and receive an in-app notification.
              </p>
            </motion.form>
          </StaggerGroup>
        </PageWrap>
      )}
    </div>
  );
};
