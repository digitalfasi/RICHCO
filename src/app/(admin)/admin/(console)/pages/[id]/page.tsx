import { PageEditor } from "@/components/admin/PageEditor";
export default async function EditPage({ params }: { params: Promise<{ id: string }> }) { return <PageEditor id={(await params).id} />; }