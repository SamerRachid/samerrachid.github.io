-- 2026-12-05: the temporary-password message of «إضافة عضو» (bk_admin_create_member → bk_admin_message_contact) is a
-- manual «direct:» send, so it kept the bot silent 48 h toward the new member. It is not the team's hand-written chat:
-- leave it out of the quiet rule (like the «direct: expiry» notices). Matched on its fixed first line.
CREATE OR REPLACE FUNCTION public.bk_intake_quiet(p_chat_id text)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare digits text; hrs int; u users; h intake_hold;
begin
  digits := bk_intake_norm_phone(p_chat_id);
  if digits is null then return json_build_object('quiet', false); end if;
  select * into h from intake_hold where bk_intake_norm_phone(chat_id) = digits and until > now() limit 1;
  if h.chat_id is not null then return json_build_object('quiet', true, 'reason', 'admin', 'collect', true, 'draft_id', h.draft_id); end if;
  select * into u from users where bk_intake_norm_phone(phone) = digits and coalesce(bot_off,false) order by created_at desc limit 1;
  if u.id is not null then return json_build_object('quiet', true, 'reason', 'member', 'user_id', u.id); end if;
  select coalesce(nullif(extras->>'intake_quiet_after_dm_hours','')::int, 48) into hrs from site_content where id = 1;
  if coalesce(hrs, 48) > 0 and exists (
       select 1 from campaign_sends s join campaigns cp on cp.id = s.campaign_id join contacts c on c.id = s.contact_id
        where s.trigger_type = 'manual' and cp.kind = 'manual' and s.channel = 'whatsapp' and s.status = 'sent'
          and coalesce(cp.title,'') not like 'direct: expiry%'
          and coalesce(cp.body_ar,'') not like '%أنشأنا لك حساباً على بلكون.%'
          and s.sent_at > now() - make_interval(hours => coalesce(hrs, 48))
          and bk_intake_norm_phone(c.phone) = digits) then
    return json_build_object('quiet', true, 'reason', 'direct_message');
  end if;
  return json_build_object('quiet', false);
end $function$;
