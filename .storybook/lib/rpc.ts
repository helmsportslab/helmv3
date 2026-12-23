/* eslint-disable @typescript-eslint/no-explicit-any */
/** Database functions the pages call, answered from the sample rows. One that is missing here answers null. */
export const answers: Record<string, any> = {
  is_super_admin: (_args: any, db: any) => db.user?.email === 'admin@example.test',
  get_baseball_conversations_with_details: (args: any, { tables: t }: any) =>
    t.baseball_conversations
      .map((c: any) => {
        const people = t.baseball_conversation_participants.filter((p: any) => p.conversation_id === c.id);
        const said = t.baseball_messages.filter((m: any) => m.conversation_id === c.id).sort((a: any, b: any) => (a.created_at < b.created_at ? 1 : -1));
        const me = people.find((p: any) => p.user_id === args.p_user_id);
        return me && {
          id: c.id, created_at: c.created_at, updated_at: c.updated_at, creator_id: c.created_by,
          last_message_content: said[0]?.content ?? null, last_message_at: said[0]?.created_at ?? null, last_message_sender_id: said[0]?.sender_id ?? null,
          unread_count: said.filter((m: any) => m.sender_id !== args.p_user_id && !(m.created_at <= me.last_read_at)).length,
          participant_ids: people.map((p: any) => p.user_id), participant_names: [],
        };
      })
      .filter(Boolean),
  get_baseball_public_player_stats: () => ({}),
  // A join code opens another school's team, since the player who signs in is already on the demo one.
  resolve_baseball_team_by_join_code: (args: any, db: any) => {
    const team = db.tables.baseball_teams?.find((t: any) => t.join_code === args.p_join_code);
    return team ? [{ id: team.id, name: team.name, team_type: team.team_type, organization_id: team.organization_id }] : [];
  },
};
