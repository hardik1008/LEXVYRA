-- Custom SQL migration file, put your code below! ---- The escalation job replays decisions to find who is still needed.
GRANT SELECT ("approver_role", "decision", "created_at") ON "approval_decisions" TO lexvyra_worker;
