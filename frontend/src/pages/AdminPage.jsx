import React from 'react';
import { Upload, FolderUp, BarChart3, FileText } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export default function AdminPage() {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200 px-6 py-4">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold">Admin Dashboard</h1>
          <button onClick={() => navigate('/')} className="text-blue-600 hover:underline">
            ← Back to Chat
          </button>
        </div>
      </header>

      <div className="p-6 max-w-7xl mx-auto">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          <DashboardCard
            icon={<Upload className="w-8 h-8" />}
            title="Upload Documents"
            description="Add documents to knowledge base"
            color="blue"
          />
          <DashboardCard
            icon={<FolderUp className="w-8 h-8" />}
            title="Document Library"
            description="Manage uploaded documents"
            color="purple"
          />
          <DashboardCard
            icon={<BarChart3 className="w-8 h-8" />}
            title="Analytics"
            description="View usage and cost analytics"
            color="green"
          />
        </div>

        <div className="mt-8 bg-white rounded-xl p-6 shadow-sm">
          <h2 className="text-lg font-semibold mb-4">Recent Activity</h2>
          <p className="text-slate-600">Admin dashboard features coming soon...</p>
        </div>
      </div>
    </div>
  );
}

function DashboardCard({ icon, title, description, color }) {
  const colors = {
    blue: 'bg-blue-50 text-blue-600',
    purple: 'bg-purple-50 text-purple-600',
    green: 'bg-green-50 text-green-600',
  };

  return (
    <div className="bg-white rounded-xl p-6 border border-slate-200 hover:shadow-md transition-shadow cursor-pointer">
      <div className={`w-16 h-16 rounded-lg ${colors[color]} flex items-center justify-center mb-4`}>
        {icon}
      </div>
      <h3 className="text-lg font-semibold text-slate-900 mb-1">{title}</h3>
      <p className="text-sm text-slate-600">{description}</p>
    </div>
  );
}
