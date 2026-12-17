# Judge path on the production install (2026-12-17)

Production environment as it stood on 2026-12-16 (app version 2.2.0; later versions changed wording, the packet space setting and the Automation form, not this path), installed in Jira and Confluence on one-atlas-wyjp, clicked through in Chrome as the site admin:

1. Apps → Outfall: first open loaded EPA's records; "Your permits" with Find your permit, "One bad month away 37", and Spring Creek open: "Keep September's ammonia average below 1.4 mg/L." / "EPA has already flagged Jul–Sep 2026. This keeps September from adding another bad month."
2. Track in Jira → "In Jira as PA26239".
3. Add the Sep 2026 report → "Sep 2026 added: months to EPA's count went from 1 to 0"; PA26239-10 (monthly report), -11, -12, -14, -15 (values over a limit), -13 (24-hour report).
4. PA26239-10 → Done: refused. "Outfall: sign-off refused. 24-hour report PA26239-13 is missing the phone date, written date and reference, and is still open. PA26239-11, PA26239-12, PA26239-14 and PA26239-15 need a cause and note. 24-hour reports: 40 CFR 122.41(l)(6)."
5. Outfall panel: ticked the four values, one cause ("Treatment upset") and a note, saved → "4 of 5 ready". 24-hour record saved (phoned, written, reference); PA26239-13 moved to Done.
6. PA26239-10 → Done: accepted. Panel: "Signed off by Janet Osei on 2026-12-17", "Certification packet in Confluence: open the page", "Download certification packet".

Found and fixed on the way: Realtime subscription crashed on the bridge's "SUBSCRIPTION_STARTED" control message (ui/api.js); a project tracked by an earlier development install kept that install's validator, so the guard now drops another Outfall environment's stale validator when attaching (guard/attach-guard.js).
