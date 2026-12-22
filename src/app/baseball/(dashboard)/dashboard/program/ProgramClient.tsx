'use client';

import { useState, useEffect, useRef } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { PageLoading } from '@/components/ui/loading';
import { useAuth } from '@/hooks/use-auth';
import { useToast } from '@/components/ui/sonner';
import { createClient } from '@/lib/supabase/client';
import {
  IconBuilding,
  IconGlobe,
  IconUpload,
} from '@/components/icons';
import Link from 'next/link';
import Image from 'next/image';
import { SectionMasthead, EditorsLetter } from '@/components/baseball/living-annual';
import { isRecruitingEnabled } from '@/lib/baseball/product-modules';
import { InlineNotice } from '@/components/fairway';

const DIVISIONS = ['D1', 'D2', 'D3', 'NAIA', 'JUCO', 'High School', 'Showcase'];

interface OrganizationData {
  id: string;
  name: string;
  type: string;
  description?: string;
  logo_url?: string;
  website_url?: string;
  location_city?: string;
  location_state?: string;
  division?: string;
  conference?: string;
  primary_color?: string;
  secondary_color?: string;
}

// Who the public program page at /baseball/program/[id] is actually for.
// That page survives the sunset — it is a program's front door for players and
// their families, not a recruiting artifact — but calling its audience
// "recruits" describes a module the product is not currently shipping, on a
// coach settings screen. The recruiting wording returns with the module.
const PUBLIC_PAGE_AUDIENCE = isRecruitingEnabled() ? 'recruits' : 'players and families';

// What a coach without the settings permission reads when a save is refused.
const NOT_ALLOWED = 'Only the head coach or staff who manage settings can change this.';

export default function ProgramClient() {
  const { user, coach, loading: authLoading } = useAuth();
  const { showToast } = useToast();
  const [organization, setOrganization] = useState<OrganizationData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [saveMessage, setSaveMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Form state
  const [formData, setFormData] = useState<Partial<OrganizationData>>({});

  useEffect(() => {
    async function fetchData() {
      if (!coach?.organization_id) {
        setLoading(false);
        return;
      }

      const supabase = createClient();

      // Fetch organization
      const { data: orgData } = await supabase
        .from('organizations')
        .select('*')
        .eq('id', coach.organization_id)
        .single();

      if (orgData) {
        // Convert null values to undefined to match TypeScript interface
        const cleanedData: OrganizationData = {
          id: orgData.id,
          name: orgData.name,
          type: orgData.type,
          description: orgData.description ?? undefined,
          logo_url: orgData.logo_url ?? undefined,
          website_url: orgData.website_url ?? undefined,
          location_city: orgData.location_city ?? undefined,
          location_state: orgData.location_state ?? undefined,
          division: orgData.division ?? undefined,
          conference: orgData.conference ?? undefined,
          primary_color: orgData.primary_color ?? undefined,
          secondary_color: orgData.secondary_color ?? undefined,
        };
        setOrganization(cleanedData);
        setFormData(cleanedData);
      }

      setLoading(false);
    }

    if (!authLoading) {
      fetchData();
    }
  }, [authLoading, coach?.organization_id]);

  const handleInputChange = (field: keyof OrganizationData, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const handleSaveBasicInfo = async () => {
    if (!organization?.id) return;

    setSaving(true);
    setSaveMessage(null);

    const supabase = createClient();
    const { data: saved, error } = await supabase
      .from('organizations')
      .update({
        name: formData.name,
        description: formData.description,
        website_url: formData.website_url,
        location_city: formData.location_city,
        location_state: formData.location_state,
        division: formData.division,
        conference: formData.conference,
        primary_color: formData.primary_color,
        secondary_color: formData.secondary_color,
        updated_at: new Date().toISOString(),
      })
      .eq('id', organization.id)
      .select('id');

    setSaving(false);

    if (error) {
      setSaveMessage({ type: 'error', text: 'Failed to save changes. Please try again.' });
    } else if (!saved?.length) {
      // Refused by the school's rule, which changes nothing and gives no error.
      setSaveMessage({ type: 'error', text: NOT_ALLOWED });
    } else {
      setSaveMessage({ type: 'success', text: 'Program info saved successfully!' });
      setTimeout(() => setSaveMessage(null), 3000);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !organization?.id) return;

    // Validate file type
    if (!file.type.startsWith('image/')) {
      showToast('Please select an image file', 'error');
      return;
    }

    // Validate file size (max 2MB)
    if (file.size > 2 * 1024 * 1024) {
      showToast('Image must be less than 2MB', 'error');
      return;
    }

    setUploadingLogo(true);

    try {
      const supabase = createClient();
      const fileExt = file.name.split('.').pop();
      const fileName = `${organization.id}-logo-${Date.now()}.${fileExt}`;
      const filePath = `organizations/${fileName}`;
      const previousLogoUrl = organization.logo_url;

      // Upload to storage
      const { error: uploadError } = await supabase.storage
        .from('logos')
        .upload(filePath, file, { upsert: true });

      if (uploadError) {
        showToast(uploadError.message || 'Failed to upload logo', 'error');
        return;
      }

      // Get public URL
      const { data: { publicUrl } } = supabase.storage
        .from('logos')
        .getPublicUrl(filePath);

      // Update organization with new logo URL
      const { data: saved, error: updateError } = await supabase
        .from('organizations')
        .update({ logo_url: publicUrl, updated_at: new Date().toISOString() })
        .eq('id', organization.id)
        .select('id');

      if (updateError || !saved?.length) {
        showToast(updateError ? updateError.message || 'Failed to update logo' : NOT_ALLOWED, 'error');
        return;
      }

      // Update local state
      setFormData(prev => ({ ...prev, logo_url: publicUrl }));
      setOrganization(prev => prev ? { ...prev, logo_url: publicUrl } : null);
      showToast('Logo updated successfully', 'success');

      // Best-effort cleanup of the previous logo object so re-uploads don't
      // orphan objects in the bucket (each upload uses a Date.now() path).
      const previousPath = previousLogoUrl?.includes('/logos/organizations/')
        ? `organizations/${previousLogoUrl.split('/logos/organizations/')[1]}`
        : null;
      if (previousPath && previousPath !== filePath) {
        void supabase.storage.from('logos').remove([previousPath]);
      }
    } catch {
      showToast('An error occurred while uploading', 'error');
    } finally {
      setUploadingLogo(false);
      // Clear the input so the same file can be selected again
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  if (authLoading || loading) return <PageLoading />;

  if (user?.role !== 'coach' || !coach) {
    return (
      <div className="mx-auto w-full max-w-[720px] space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <SectionMasthead eyebrow="THE PRESSBOX · SETTINGS" title="Program Profile" ink="team">
          <p className="font-annual text-body-sm text-text-secondary">Coach access required</p>
        </SectionMasthead>
        <EditorsLetter
          ink="team"
          title="Coaches only."
          body="This page is only available to coaches."
        />
      </div>
    );
  }

  if (!organization) {
    return (
      <div className="mx-auto w-full max-w-[720px] space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <SectionMasthead eyebrow="THE PRESSBOX · SETTINGS" title="Program Profile" ink="team">
          <p className="font-annual text-body-sm text-text-secondary">No organization found</p>
        </SectionMasthead>
        <EditorsLetter
          ink="team"
          title="No program found."
          body="Your account is not associated with a program yet."
        />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[720px] space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <SectionMasthead
        eyebrow="THE PRESSBOX · SETTINGS"
        title="Program Profile"
        ink="team"
        actions={
          <Button asChild variant="secondary" size="sm" className="gap-2">
            <Link href={`/baseball/program/${organization.id}`} target="_blank">
              <IconGlobe size={14} />
              View Public Page
            </Link>
          </Button>
        }
      >
        <p className="font-annual text-body-sm text-text-secondary">{`Customize how your program appears to ${PUBLIC_PAGE_AUDIENCE}`}</p>
      </SectionMasthead>

      <div>
        <Card variant="glass">
          <CardContent className="p-6">
            <div className="space-y-6">
              <div>
                <h3 className="text-lg font-semibold tracking-tight text-warm-900 mb-2">Program Information</h3>
                <p className="text-sm leading-relaxed text-warm-500">
                  {`This information appears on your public program page, which ${PUBLIC_PAGE_AUDIENCE} can view.`}
                </p>
              </div>

              {/* Logo Preview */}
              <div className="flex items-start gap-6 p-4 bg-warm-50 rounded-xl">
                {formData.logo_url ? (
                  <Image
                    src={formData.logo_url}
                    alt="Program logo"
                    width={96}
                    height={96}
                    className="w-24 h-24 rounded-xl object-cover border-2 border-white shadow-lg"
                    unoptimized
                  />
                ) : (
                  <div className="w-24 h-24 rounded-xl bg-primary-600 flex items-center justify-center">
                    <IconBuilding size={40} className="text-white" />
                  </div>
                )}
                <div>
                  <h4 className="font-medium text-warm-900 mb-1">Program Logo</h4>
                  <p className="text-sm leading-relaxed text-warm-500 mb-3">Upload a logo for your program page (max 2MB).</p>
                  <Input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleLogoUpload}
                    className="hidden"
                    id="logo-upload"
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => fileInputRef.current?.click()}
                    isLoading={uploadingLogo}
                  >
                    {!uploadingLogo && <IconUpload size={14} className="mr-2" />}
                    {uploadingLogo ? 'Uploading...' : 'Upload Logo'}
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Input
                  label="Program Name"
                  value={formData.name || ''}
                  onChange={(e) => handleInputChange('name', e.target.value)}
                  placeholder="Texas A&M University Baseball"
                />

                <Input
                  label="Website URL"
                  value={formData.website_url || ''}
                  onChange={(e) => handleInputChange('website_url', e.target.value)}
                  placeholder="https://12thman.com/baseball"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Select
                    label="Division"
                    placeholder="Select Division"
                    value={formData.division || ''}
                    onChange={(value) => handleInputChange('division', value)}
                    options={DIVISIONS.map(div => ({ value: div, label: div }))}
                  />
                </div>

                <Input
                  label="Conference"
                  value={formData.conference || ''}
                  onChange={(e) => handleInputChange('conference', e.target.value)}
                  placeholder="SEC"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Input
                  label="City"
                  value={formData.location_city || ''}
                  onChange={(e) => handleInputChange('location_city', e.target.value)}
                  placeholder="College Station"
                />

                <Input
                  label="State"
                  value={formData.location_state || ''}
                  onChange={(e) => handleInputChange('location_state', e.target.value)}
                  placeholder="TX"
                />
              </div>

              <div>
                <Textarea
                  id="program-description"
                  label="About Your Program"
                  value={formData.description || ''}
                  onChange={(e) => handleInputChange('description', e.target.value)}
                  rows={5}
                  placeholder={`Tell ${PUBLIC_PAGE_AUDIENCE} about your program, culture, and what makes it special...`}
                />
              </div>

              {/* Color Settings */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="program-primary-color" className="block text-sm font-medium text-warm-700 mb-2">Primary Color</label>
                  <div className="flex items-center gap-3">
                    <Input
                      id="program-primary-color"
                      type="color"
                      value={formData.primary_color || '#16A34A'}
                      onChange={(e) => handleInputChange('primary_color', e.target.value)}
                      className="w-10 h-10 min-h-0 p-1 rounded-lg cursor-pointer"
                    />
                    <Input
                      type="text"
                      value={formData.primary_color || '#16A34A'}
                      onChange={(e) => handleInputChange('primary_color', e.target.value)}
                      className="flex-1"
                      placeholder="#16A34A"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="program-secondary-color" className="block text-sm font-medium text-warm-700 mb-2">Secondary Color</label>
                  <div className="flex items-center gap-3">
                    <Input
                      id="program-secondary-color"
                      type="color"
                      value={formData.secondary_color || '#FFFFFF'}
                      onChange={(e) => handleInputChange('secondary_color', e.target.value)}
                      className="w-10 h-10 min-h-0 p-1 rounded-lg cursor-pointer"
                    />
                    <Input
                      type="text"
                      value={formData.secondary_color || '#FFFFFF'}
                      onChange={(e) => handleInputChange('secondary_color', e.target.value)}
                      className="flex-1"
                      placeholder="#FFFFFF"
                    />
                  </div>
                </div>
              </div>

              {/* Save Button */}
              {saveMessage && (
                <InlineNotice tone={saveMessage.type === 'success' ? 'success' : 'danger'}>
                  {saveMessage.text}
                </InlineNotice>
              )}
              <div className="flex items-center justify-end pt-4 border-t border-warm-200">
                <Button onClick={handleSaveBasicInfo} isLoading={saving}>
                  Save Changes
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
