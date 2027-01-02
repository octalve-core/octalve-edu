# 0020 — A family without an account signs in with an access code that opens that family's portal only

Status: Accepted
Decided by: the maintainer, asked whether they accept the design below, "yes, I accept the design, build the family access codes" · Date: 2027-01-02
Recorded: 2027-01-01 (drafted by an agent)

## Context

Pupils and guardians sign in with an e-mail address and a password. Many families have no e-mail address. The maintainer decided they are offered both accounts and access codes.

Three facts decide what is practical:

- The records of pupils and guardians already exist, each optionally linked to an account (`userId`). The portal, results, fees, practice and forms find a family's records by the signed-in account, in 47 files.
- A session belongs to a `User`. Every authorization check reads that person's membership in the school.
- A code is shorter and easier to pass on than a password, is printed on paper, and is often shared within a household.

## Decision

- **A code opens an ordinary account that has no e-mail address and no password.** Making a code for a guardian or pupil without an account creates that account and its pupil or parent membership, and links the record. Nothing else in the application treats it as a new kind of person.
- **A record with a real account has no code.** When such an account is linked, the code stops working and its sessions end. A code therefore never opens an account that somebody else also signs into, and never one with a staff role.
- **A code session is less than a password session:** it acts only in that school and only as pupil or guardian, lasts 12 hours at most, cannot be remembered, and reaches no page that changes the account (password, e-mail, two-step verification, devices).
- **The door** is the school's own address: the school's code in the address, a pupil's admission number, and the access code. A guardian gives the admission number of any child linked to them. Nothing else is accepted: no date of birth, telephone number or e-mail in place of the code.
- **The code** is 8 characters from an alphabet without look-alikes, with at least one letter and one digit. Only a slow hash with a server secret is kept. It is shown once, on a printable slip. A new code stops the old one and ends its sessions.
- **It lasts one term.** It records the current term when made (`AcademicPeriod.isCurrent`) and works only while that term is current. With no current term, none can be made.
- **One code for each guardian,** whatever the number of children, and one for each pupil. An approved guardian link is what a code reaches; a revoked one is reached no longer, at the next request.
- **Off until a school turns it on,** separately for pupils and for guardians.
- **Who makes codes:** a school administrator. A campus administrator only for a family whose children are all at their campus.
- **Guessing is limited** by admission number, by network address and by school, and every failure answers the same.

## Alternatives Considered

- **A separate kind of session that carries a pupil or guardian record and no account:** each of the 47 places, and every future one, would need a second rule for who is asking. One forgotten place is a leak or a broken screen.
- **A code that only helps somebody create a real account, once:** the safest, but it needs an e-mail address, which is what these families lack.
- **Admission number with date of birth or telephone number (as AlEemaan first had):** classmates and relatives know them.

## Consequences

- The members list and the people screens must tell a code account apart from a real one, and inviting a family later must replace it.
- A code on paper can be read by whoever holds the paper. The limits are the short session, the term, and a new code at the office.
- A new server secret for the hash, with no fallback value.
- **Revisit if:** families need to pay by card or change their details with a code alone, or a school asks for codes that outlast a term.

## Enforced by

Tests of the door, of what a code session may reach, and of every way a code ends. None exists yet.

## Binds

- `src/lib/auth/`, `src/lib/people/`, `src/lib/portal/`
- `docs/tasks/0108-family-access-codes.md`
