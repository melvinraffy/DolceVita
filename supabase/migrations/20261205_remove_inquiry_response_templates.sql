-- Retire administrator-managed FAQ templates and their automatic answers.
drop function if exists public.customer_inquiry_template_options();
drop function if exists public.customer_send_inquiry_template(bigint,bigint);
drop function if exists public.public_inquiry_template_options();
drop function if exists public.guest_send_inquiry_template(bigint);
drop function if exists public.guest_send_inquiry_template(bigint,bigint,uuid);
drop table if exists public.inquiry_response_templates cascade;
drop function if exists public.set_inquiry_response_template_owner();