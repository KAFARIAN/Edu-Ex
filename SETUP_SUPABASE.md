# Accounts and database setup (Supabase)

## Before you start
If the hackathon version is still being judged, do not change `main` or its Render and Vercel
settings. Upload these files to a new branch and test with a separate Render service.

## 1. Create the Supabase project
1. Create a project at supabase.com. Use a long database password made of letters and numbers.
2. Click **Connect**, choose **Session pooler**, copy the string and put your password in it.
3. From **Project Settings**, copy the **Project URL** and the **anon** or **publishable** key.
   Never use the `service_role` or secret key.

## 2. Authentication settings
1. **Authentication > URL Configuration:** set Site URL to your website address and add it to Redirect URLs.
2. Email: Supabase's built-in email sends only to your own team members, about 2 an hour.
   - For a demo, turn **Confirm email** off (Authentication > Sign In / Providers > Email).
     Anyone can then sign up with any address, and password reset reaches team members only.
   - For real users, set up custom SMTP and keep **Confirm email** on.

## 3. Server variables (Render > Environment)
| Name | Value |
| --- | --- |
| `DATABASE_URL` | the Session pooler string |
| `SUPABASE_URL` | Project URL |
| `SUPABASE_ANON_KEY` | anon or publishable key |
| `ALLOWED_ORIGINS` | your website address, with no `/` at the end |

Remove `ADMIN_CODE` and `ADMIN_PASSWORD`; they are no longer used.

## 4. Website variables (Vercel > Settings > Environment Variables)
| Name | Value |
| --- | --- |
| `VITE_API_URL` | your Render address (already set) |
| `VITE_SUPABASE_URL` | Project URL |
| `VITE_SUPABASE_ANON_KEY` | anon or publishable key |

Redeploy both. The server creates the tables itself, with row level security on.

## 5. Make yourself the admin
Create your account on the website first. Then in Supabase's **SQL Editor** run, with your email:

```sql
update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'::jsonb
where email = 'you@example.com';
```

Wait a minute, reload the website, and **Admin** appears in the menu.

## Who can do what
| Action | Who |
| --- | --- |
| Browse needs, requests and scores | Anyone |
| Post a request, list or send your own item, use your credits | Signed-in users |
| Confirm a delivery | The recipient (or the admin, never for their own item) |
| Record learning scores | The receiving school or the admin |
| Verify schools, upload data, retrain or restore the model | Admin only |

## Test it with three accounts
1. School: sign up, use the school's name, post a request.
2. Admin: verify the school.
3. Donor: sign up, **Donate**, fulfil the request.
4. School: **My activity > Deliveries**, choose the condition received.
5. Donor: check **Credits & books**.

## Limits
- One person can open several accounts, so local swaps could be faked between them.
- School identity is checked only by the admin's own judgement.
- Existing test data in the old SQLite file is not copied across.
- Without `DATABASE_URL` the server falls back to a local SQLite file.
